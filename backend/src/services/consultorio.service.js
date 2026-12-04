const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError, ValidationErrors } = require('../utils/errors');
const v = require('../utils/validators');
const t = require('../utils/tiempo');
const { profesionalPropio } = require('../middlewares/auth');
const { SQL_ACTIVO_FUTURO, SELECT_TURNO_RESUMEN } = require('./turnoComun');

const SELECT_CONSULTORIO = `
  SELECT c.id, c.numero, c.piso, c.ubicacion, c.activo, c.fecha_creacion, c.fecha_baja,
    COALESCE((SELECT json_agg(json_build_object('id', e.id, 'nombre', e.nombre, 'activo', e.activo) ORDER BY e.nombre)
                FROM consultorio_especialidades ce JOIN especialidades e ON e.id = ce.especialidad_id
               WHERE ce.consultorio_id = c.id), '[]') AS especialidades,
    COALESCE((SELECT json_agg(json_build_object('id', p.id, 'nombre', p.nombre, 'apellido', p.apellido)
                              ORDER BY p.apellido)
                FROM profesional_consultorios pc JOIN profesionales p ON p.id = pc.profesional_id
               WHERE pc.consultorio_id = c.id AND p.activo), '[]') AS profesionales
  FROM consultorios c
`;

/** Listado (HU12). El profesional ve solo sus consultorios asignados. */
const listar = async (user, query = {}) => {
  const condiciones = [];
  const params = [];
  const propio = profesionalPropio(user);
  if (propio) {
    params.push(propio);
    condiciones.push(`EXISTS (SELECT 1 FROM profesional_consultorios x WHERE x.consultorio_id = c.id AND x.profesional_id = $${params.length})`);
  }
  if (query.incluir_inactivos !== 'true') condiciones.push('c.activo');
  if (v.entero(query.especialidad_id)) {
    params.push(v.entero(query.especialidad_id));
    condiciones.push(`EXISTS (SELECT 1 FROM consultorio_especialidades x WHERE x.consultorio_id = c.id AND x.especialidad_id = $${params.length})`);
  }
  const q = String(query.q || '').trim().toLowerCase();
  if (q) {
    params.push(`%${q}%`);
    condiciones.push(`(lower(c.numero) LIKE $${params.length} OR lower(c.ubicacion) LIKE $${params.length})`);
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const result = await pool.query(`${SELECT_CONSULTORIO} ${where} ORDER BY c.activo DESC, c.numero`, params);
  return result.rows;
};

const buscar = async (client, id) => {
  const r = await client.query(`${SELECT_CONSULTORIO} WHERE c.id = $1`, [v.entero(id)]);
  return r.rows[0] ?? null;
};

const obtener = async (user, id) => {
  const consultorio = await buscar(pool, id);
  const propio = profesionalPropio(user);
  if (!consultorio || (propio && !consultorio.profesionales.some((p) => p.id === propio))) {
    throw AppError.notFound('El consultorio no existe');
  }
  return consultorio;
};

/**
 * Ocupacion de un dia (HU12 criterio 3): franjas de los profesionales en el
 * consultorio, turnos activos y huecos libres dentro de cada franja.
 */
const ocupacion = async (user, id, query) => {
  const consultorio = await obtener(user, id);
  const fecha = v.fecha(query.fecha) ?? t.ahoraArgentina().fecha;
  const dia = t.diaSemanaIso(fecha);

  const [franjas, turnos, feriado] = await Promise.all([
    pool.query(
      `SELECT to_char(h.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(h.hora_fin, 'HH24:MI') AS hora_fin,
              p.id AS profesional_id, p.nombre || ' ' || p.apellido AS profesional
         FROM horarios_profesionales h JOIN profesionales p ON p.id = h.profesional_id AND p.activo
        WHERE h.consultorio_id = $1 AND h.dia_semana = $2 ORDER BY h.hora_inicio`,
      [consultorio.id, dia]
    ),
    pool.query(
      `${SELECT_TURNO_RESUMEN} WHERE t.consultorio_id = $1 AND t.fecha = $2 AND t.estado IN ('pendiente', 'confirmado')
       ORDER BY t.hora_inicio`,
      [consultorio.id, fecha]
    ),
    pool.query('SELECT descripcion FROM feriados WHERE fecha = $1', [fecha]),
  ]);

  const libres = [];
  for (const franja of franjas.rows) {
    let cursor = t.aMinutos(franja.hora_inicio);
    const fin = t.aMinutos(franja.hora_fin);
    const ocupados = turnos.rows
      .filter((tu) => t.seSuperponen(tu.hora_inicio, tu.hora_fin, franja.hora_inicio, franja.hora_fin))
      .sort((a, b) => t.aMinutos(a.hora_inicio) - t.aMinutos(b.hora_inicio));
    for (const tu of ocupados) {
      if (t.aMinutos(tu.hora_inicio) > cursor) {
        libres.push({ hora_inicio: t.desdeMinutos(cursor), hora_fin: tu.hora_inicio, profesional: franja.profesional });
      }
      cursor = Math.max(cursor, t.aMinutos(tu.hora_fin));
    }
    if (cursor < fin) libres.push({ hora_inicio: t.desdeMinutos(cursor), hora_fin: franja.hora_fin, profesional: franja.profesional });
  }

  return {
    consultorio: { id: consultorio.id, numero: consultorio.numero },
    fecha,
    feriado: feriado.rows[0]?.descripcion ?? null,
    franjas: franjas.rows,
    turnos: turnos.rows,
    libres,
  };
};

const leerDatos = (data) => {
  const errores = new ValidationErrors();
  const datos = {
    numero: v.texto(data.numero),
    piso: v.texto(data.piso),
    ubicacion: v.texto(data.ubicacion),
    especialidad_ids: v.listaEnteros(data.especialidad_ids),
  };
  errores
    .check(datos.numero && /^[A-Za-z0-9 -]{1,20}$/.test(datos.numero), 'numero', 'Ingresá un número válido (letras, números o guion)')
    .check(datos.piso && /^[A-Za-z0-9 -]{1,10}$/.test(datos.piso), 'piso', 'Ingresá un piso válido')
    .check(datos.ubicacion && datos.ubicacion.length <= 150, 'ubicacion', 'Ingresá la ubicación (máximo 150 caracteres)')
    .check(datos.especialidad_ids.length > 0, 'especialidad_ids', 'Elegí al menos una especialidad admitida');
  errores.throwIfAny();
  return datos;
};

const verificarDatos = async (client, datos, excluirId = null) => {
  const dup = await client.query(
    'SELECT 1 FROM consultorios WHERE lower(numero) = lower($1) AND ($2::int IS NULL OR id <> $2)',
    [datos.numero, excluirId]
  );
  if (dup.rows.length) throw AppError.conflict('El consultorio ya existe', { campos: { numero: 'El consultorio ya existe' } });
  const esp = await client.query('SELECT id, activo FROM especialidades WHERE id = ANY($1::int[])', [datos.especialidad_ids]);
  if (esp.rows.length !== datos.especialidad_ids.length) throw AppError.badRequest('Alguna especialidad no existe');
};

const guardarEspecialidades = async (client, consultorioId, ids) => {
  await client.query('DELETE FROM consultorio_especialidades WHERE consultorio_id = $1', [consultorioId]);
  for (const id of ids) {
    await client.query('INSERT INTO consultorio_especialidades (consultorio_id, especialidad_id) VALUES ($1, $2)', [
      consultorioId,
      id,
    ]);
  }
};

const crear = (user, data) =>
  withTransaction(async (client) => {
    const datos = leerDatos(data);
    await verificarDatos(client, datos);
    const r = await client.query(
      'INSERT INTO consultorios (numero, piso, ubicacion) VALUES ($1, $2, $3) RETURNING id',
      [datos.numero, datos.piso, datos.ubicacion]
    );
    await guardarEspecialidades(client, r.rows[0].id, datos.especialidad_ids);
    return buscar(client, r.rows[0].id);
  });

/**
 * Modificacion (HU13). Bloquea quitar una especialidad con turnos futuros en
 * el consultorio; si algun profesional asignado quedaria sin especialidad
 * compatible, pide confirmacion y al confirmar le quita la asignacion.
 */
const actualizar = (user, id, data) =>
  withTransaction(async (client) => {
    const actual = await buscar(client, id);
    if (!actual) throw AppError.notFound('El consultorio no existe');
    if (!actual.activo) throw AppError.badRequest('El consultorio está dado de baja. Reactivalo para modificarlo');
    const datos = leerDatos(data);
    await verificarDatos(client, datos, actual.id);

    const quitadas = actual.especialidades.filter((e) => !datos.especialidad_ids.includes(e.id));
    for (const esp of quitadas) {
      const r = await client.query(
        `SELECT count(*) AS total FROM turnos t
          WHERE t.consultorio_id = $1 AND t.especialidad_id = $2 AND ${SQL_ACTIVO_FUTURO}`,
        [actual.id, esp.id]
      );
      if (r.rows[0].total > 0) {
        throw AppError.conflict(`Hay ${r.rows[0].total} turnos futuros de ${esp.nombre} en el consultorio`);
      }
    }

    // Profesionales asignados que quedarian sin ninguna especialidad compatible.
    const sinCompatibles = await client.query(
      `SELECT p.id, p.nombre || ' ' || p.apellido AS nombre
         FROM profesional_consultorios pc JOIN profesionales p ON p.id = pc.profesional_id
        WHERE pc.consultorio_id = $1
          AND NOT EXISTS (SELECT 1 FROM profesional_especialidades pe
                           WHERE pe.profesional_id = p.id AND pe.especialidad_id = ANY($2::int[]))`,
      [actual.id, datos.especialidad_ids]
    );
    if (sinCompatibles.rows.length) {
      if (data.confirmar !== true) {
        throw AppError.conflict(
          `${sinCompatibles.rows.map((p) => p.nombre).join(', ')} quedaría sin especialidades compatibles y se le quitará la asignación`,
          { code: 'REQUIERE_CONFIRMACION', profesionales: sinCompatibles.rows }
        );
      }
      for (const prof of sinCompatibles.rows) {
        const futuros = await client.query(
          `SELECT count(*) AS total FROM turnos t
            WHERE t.profesional_id = $1 AND t.consultorio_id = $2 AND ${SQL_ACTIVO_FUTURO}`,
          [prof.id, actual.id]
        );
        if (futuros.rows[0].total > 0) {
          throw AppError.conflict(`${prof.nombre} tiene turnos futuros en este consultorio. Reprogramalos antes`);
        }
        await client.query('DELETE FROM horarios_profesionales WHERE profesional_id = $1 AND consultorio_id = $2', [
          prof.id,
          actual.id,
        ]);
        await client.query('DELETE FROM profesional_consultorios WHERE profesional_id = $1 AND consultorio_id = $2', [
          prof.id,
          actual.id,
        ]);
      }
    }

    await client.query(
      'UPDATE consultorios SET numero = $1, piso = $2, ubicacion = $3, fecha_modificacion = now() WHERE id = $4',
      [datos.numero, datos.piso, datos.ubicacion, actual.id]
    );
    await guardarEspecialidades(client, actual.id, datos.especialidad_ids);
    return buscar(client, actual.id);
  });

/** Baja logica y reactivacion (HU14). */
const cambiarEstado = (user, id, data) =>
  withTransaction(async (client) => {
    if (typeof data.activo !== 'boolean') throw AppError.badRequest('Estado no válido');
    const actual = await buscar(client, id);
    if (!actual) throw AppError.notFound('El consultorio no existe');

    if (!data.activo) {
      const futuros = await client.query(
        `${SELECT_TURNO_RESUMEN} WHERE t.consultorio_id = $1 AND ${SQL_ACTIVO_FUTURO} ORDER BY t.fecha, t.hora_inicio`,
        [actual.id]
      );
      if (futuros.rows.length) {
        throw AppError.conflict(
          `Tiene ${futuros.rows.length} turnos futuros. Reprogramalos antes de darlo de baja`,
          { code: 'TURNOS_AFECTADOS', turnos: futuros.rows }
        );
      }
    }
    await client.query(
      `UPDATE consultorios SET activo = $1, fecha_baja = CASE WHEN $1 THEN NULL ELSE now() END,
              fecha_modificacion = now() WHERE id = $2`,
      [data.activo, actual.id]
    );
    return buscar(client, actual.id);
  });

module.exports = { listar, obtener, ocupacion, crear, actualizar, cambiarEstado };
