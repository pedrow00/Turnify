const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError, ValidationErrors } = require('../utils/errors');
const v = require('../utils/validators');
const t = require('../utils/tiempo');
const { profesionalPropio, esAdmin } = require('../middlewares/auth');
const { SQL_ACTIVO_FUTURO, SELECT_TURNO, SELECT_TURNO_RESUMEN, cancelarTurnos } = require('./turnoComun');

/**
 * Un paciente es "del profesional" si el profesional lo registro o tuvo/tiene
 * un turno con el (HU8 criterio 5, HU9). Solo sobre esos ve la ficha completa.
 */
const SQL_ES_DEL_PROFESIONAL = (param) => `(
  pa.registrado_por_profesional_id = ${param}
  OR EXISTS (SELECT 1 FROM turnos tx WHERE tx.paciente_id = pa.id AND tx.profesional_id = ${param})
)`;

const SELECT_PACIENTE = `
  SELECT pa.*,
    COALESCE((SELECT json_agg(json_build_object('id', o.id, 'nombre', o.nombre, 'numero_afiliado', pos.numero_afiliado)
                              ORDER BY o.nombre)
                FROM paciente_obras_sociales pos JOIN obras_sociales o ON o.id = pos.obra_social_id
               WHERE pos.paciente_id = pa.id), '[]') AS obras_sociales,
    date_part('year', age(hoy_ar(), pa.fecha_nacimiento))::int AS edad,
    CASE WHEN cu.id IS NULL THEN NULL ELSE cu.nombre || ' ' || cu.apellido END AS creado_por_nombre,
    CASE WHEN mu.id IS NULL THEN NULL ELSE mu.nombre || ' ' || mu.apellido END AS modificado_por_nombre,
    CASE WHEN bu.id IS NULL THEN NULL ELSE bu.nombre || ' ' || bu.apellido END AS baja_por_nombre,
    (SELECT min(t.fecha + t.hora_inicio) FROM turnos t WHERE t.paciente_id = pa.id AND ${SQL_ACTIVO_FUTURO}) AS proximo_turno
  FROM pacientes pa
  LEFT JOIN usuarios cu ON cu.id = pa.creado_por
  LEFT JOIN usuarios mu ON mu.id = pa.modificado_por
  LEFT JOIN usuarios bu ON bu.id = pa.baja_por
`;

const PAGE_SIZE = 50;

/**
 * Listado (HU8). Admin y secretaria ven todo; el profesional busca entre los
 * activos y recibe solo nombre, apellido y DNI, mas `es_mio` para saber si
 * puede abrir la ficha (RNF-09).
 */
const listar = async (user, query = {}) => {
  const propio = profesionalPropio(user);
  const condiciones = [];
  const params = [];
  const add = (sql, valor) => {
    params.push(valor);
    condiciones.push(sql.replaceAll('?', `$${params.length}`));
  };

  if (propio) condiciones.push('pa.activo');
  else if (query.estado === 'inactivo') condiciones.push('NOT pa.activo');
  else if (query.estado !== 'todos') condiciones.push('pa.activo');

  const q = String(query.q || '').trim().toLowerCase();
  if (q) {
    add(
      `(pa.dni LIKE ? OR lower(pa.nombre || ' ' || pa.apellido) LIKE ? OR lower(pa.apellido || ' ' || pa.nombre) LIKE ?
        ${propio ? '' : `OR EXISTS (SELECT 1 FROM paciente_obras_sociales pos JOIN obras_sociales o ON o.id = pos.obra_social_id
                                    WHERE pos.paciente_id = pa.id AND lower(o.nombre) LIKE ?)`})`,
      `%${q}%`
    );
  }
  if (!propio && v.entero(query.obra_social_id)) {
    add('EXISTS (SELECT 1 FROM paciente_obras_sociales pos WHERE pos.paciente_id = pa.id AND pos.obra_social_id = ?)', v.entero(query.obra_social_id));
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const page = Math.max(1, Number(query.page) || 1);
  const limite = Math.min(Number(query.limite) || PAGE_SIZE, 200);

  if (propio) {
    params.push(propio);
    const p = `$${params.length}`;
    const r = await pool.query(
      `SELECT pa.id, pa.nombre, pa.apellido, pa.dni, pa.activo, ${SQL_ES_DEL_PROFESIONAL(p)} AS es_mio
         FROM pacientes pa ${where}
        ORDER BY lower(pa.apellido), lower(pa.nombre)
        LIMIT ${limite} OFFSET ${(page - 1) * limite}`,
      params
    );
    const total = await pool.query(`SELECT count(*) AS total FROM pacientes pa ${where}`, params.slice(0, -1));
    return { items: r.rows, total: total.rows[0].total, page, page_size: limite, vista_limitada: true };
  }

  const [items, total] = await Promise.all([
    pool.query(
      `${SELECT_PACIENTE} ${where} ORDER BY lower(pa.apellido), lower(pa.nombre)
       LIMIT ${limite} OFFSET ${(page - 1) * limite}`,
      params
    ),
    pool.query(`SELECT count(*) AS total FROM pacientes pa ${where}`, params),
  ]);
  return { items: items.rows, total: total.rows[0].total, page, page_size: limite, vista_limitada: false };
};

const esDelProfesional = async (client, pacienteId, profesionalId) => {
  const r = await client.query(`SELECT ${SQL_ES_DEL_PROFESIONAL('$2')} AS es_mio FROM pacientes pa WHERE pa.id = $1`, [
    pacienteId,
    profesionalId,
  ]);
  return Boolean(r.rows[0]?.es_mio);
};

const buscar = async (client, id) => {
  const r = await client.query(`${SELECT_PACIENTE} WHERE pa.id = $1`, [v.entero(id)]);
  return r.rows[0] ?? null;
};

/** Ficha completa (HU8). Un profesional solo abre la de sus pacientes; si no, 404. */
const obtener = async (user, id) => {
  const paciente = await buscar(pool, id);
  const propio = profesionalPropio(user);
  if (!paciente || (propio && !(await esDelProfesional(pool, paciente.id, propio)))) {
    throw AppError.notFound('El paciente no existe');
  }
  return paciente;
};

// ---------------------------------------------------------------------------
// Alta y modificacion (HU7, HU9)
// ---------------------------------------------------------------------------

const leerDatos = (data) => {
  const errores = new ValidationErrors();
  const datos = {
    nombre: v.nombrePersona(data.nombre),
    apellido: v.nombrePersona(data.apellido),
    dni: v.dni(data.dni),
    fecha_nacimiento: v.fecha(data.fecha_nacimiento),
    sexo: v.texto(data.sexo),
    email: v.email(data.email),
    telefono: v.telefono(data.telefono),
    provincia_id: v.texto(data.provincia_id),
    provincia_nombre: v.texto(data.provincia_nombre),
    localidad_id: v.texto(data.localidad_id),
    localidad_nombre: v.texto(data.localidad_nombre),
    calle: v.texto(data.calle),
    numero: v.texto(data.numero),
    piso: v.texto(data.piso),
    dpto: v.texto(data.dpto),
    codigo_postal: v.texto(data.codigo_postal),
    observaciones: v.texto(data.observaciones),
  };
  errores
    .check(datos.nombre, 'nombre', 'Ingresá un nombre válido (solo letras)')
    .check(datos.apellido, 'apellido', 'Ingresá un apellido válido (solo letras)')
    .check(datos.dni, 'dni', 'El DNI debe tener 7 u 8 dígitos')
    .check(datos.email, 'email', 'Ingresá un email válido')
    .check(datos.telefono, 'telefono', 'El teléfono debe tener entre 8 y 15 dígitos')
    .check(datos.provincia_id && datos.provincia_nombre, 'provincia_id', 'Elegí la provincia')
    .check(datos.localidad_id && datos.localidad_nombre, 'localidad_id', 'Elegí la localidad');

  if (!datos.fecha_nacimiento) {
    errores.add('fecha_nacimiento', 'Ingresá la fecha de nacimiento');
  } else {
    const hoy = t.ahoraArgentina().fecha;
    const minima = `${Number(hoy.slice(0, 4)) - 120}${hoy.slice(4)}`;
    if (datos.fecha_nacimiento > hoy || datos.fecha_nacimiento < minima) {
      errores.add('fecha_nacimiento', 'Fecha de nacimiento inválida');
    }
  }
  if (datos.codigo_postal && !/^[A-Za-z0-9]{4,8}$/.test(datos.codigo_postal)) {
    errores.add('codigo_postal', 'Código postal inválido');
  }
  if (datos.observaciones && datos.observaciones.length > 1000) {
    errores.add('observaciones', 'Las observaciones no pueden superar los 1000 caracteres');
  }

  const obras = (Array.isArray(data.obras_sociales) ? data.obras_sociales : [])
    .map((o) => ({ obra_social_id: v.entero(o.obra_social_id ?? o.id), numero_afiliado: v.texto(o.numero_afiliado) }))
    .filter((o) => o.obra_social_id);
  if (new Set(obras.map((o) => o.obra_social_id)).size !== obras.length) {
    errores.add('obras_sociales', 'No se puede repetir una obra social');
  }
  if (obras.some((o) => o.numero_afiliado && o.numero_afiliado.length > 40)) {
    errores.add('obras_sociales', 'El número de afiliado no puede superar los 40 caracteres');
  }
  errores.throwIfAny();
  return { datos, obras };
};

const verificarDni = async (client, dni, excluirId = null) => {
  const r = await client.query('SELECT id FROM pacientes WHERE dni = $1 AND ($2::int IS NULL OR id <> $2)', [dni, excluirId]);
  if (r.rows[0]) {
    throw AppError.conflict('Ya existe un paciente con ese DNI', {
      campos: { dni: 'Ya existe un paciente con ese DNI' },
      paciente_id: r.rows[0].id,
    });
  }
};

const guardarObras = async (client, pacienteId, obras) => {
  if (obras.length) {
    const existentes = await client.query('SELECT id FROM obras_sociales WHERE id = ANY($1::int[])', [
      obras.map((o) => o.obra_social_id),
    ]);
    if (existentes.rows.length !== obras.length) throw AppError.badRequest('Alguna obra social no existe');
  }
  await client.query('DELETE FROM paciente_obras_sociales WHERE paciente_id = $1', [pacienteId]);
  for (const o of obras) {
    await client.query(
      'INSERT INTO paciente_obras_sociales (paciente_id, obra_social_id, numero_afiliado) VALUES ($1, $2, $3)',
      [pacienteId, o.obra_social_id, o.numero_afiliado]
    );
  }
};

const COLUMNAS = [
  'nombre', 'apellido', 'dni', 'fecha_nacimiento', 'sexo', 'email', 'telefono', 'provincia_id', 'provincia_nombre',
  'localidad_id', 'localidad_nombre', 'calle', 'numero', 'piso', 'dpto', 'codigo_postal', 'observaciones',
];

const crear = (user, data) =>
  withTransaction(async (client) => {
    const { datos, obras } = leerDatos(data);
    await verificarDni(client, datos.dni);
    const propio = profesionalPropio(user);
    const valores = COLUMNAS.map((c) => datos[c]);
    const r = await client.query(
      `INSERT INTO pacientes (${COLUMNAS.join(', ')}, registrado_por_profesional_id, creado_por, modificado_por)
       VALUES (${COLUMNAS.map((_, i) => `$${i + 1}`).join(', ')}, $${COLUMNAS.length + 1}, $${COLUMNAS.length + 2}, $${COLUMNAS.length + 2})
       RETURNING id`,
      [...valores, propio, user.id]
    );
    await guardarObras(client, r.rows[0].id, obras);
    return buscar(client, r.rows[0].id);
  });

const actualizar = (user, id, data) =>
  withTransaction(async (client) => {
    const actual = await buscar(client, id);
    const propio = profesionalPropio(user);
    if (!actual) throw AppError.notFound('El paciente no existe');
    if (propio && !(await esDelProfesional(client, actual.id, propio))) {
      throw AppError.forbidden('Solo podés modificar pacientes que registraste o que tienen turnos con vos');
    }
    if (!actual.activo) throw AppError.badRequest('El paciente está dado de baja. Reactivalo para modificarlo');

    const { datos, obras } = leerDatos(data);
    // Corregir el DNI queda reservado al administrador (HU9 criterio 2).
    if (datos.dni !== actual.dni) {
      if (!esAdmin(user)) {
        throw AppError.forbidden('Solo el administrador puede corregir el DNI', {
          campos: { dni: 'Solo el administrador puede corregir el DNI' },
        });
      }
      await verificarDni(client, datos.dni, actual.id);
    }

    const sets = COLUMNAS.map((c, i) => `${c} = $${i + 1}`).join(', ');
    await client.query(
      `UPDATE pacientes SET ${sets}, fecha_modificacion = now(), modificado_por = $${COLUMNAS.length + 1}
        WHERE id = $${COLUMNAS.length + 2}`,
      [...COLUMNAS.map((c) => datos[c]), user.id, actual.id]
    );
    await guardarObras(client, actual.id, obras);
    return buscar(client, actual.id);
  });

// ---------------------------------------------------------------------------
// Baja logica y reactivacion (HU10)
// ---------------------------------------------------------------------------

const cambiarEstado = (user, id, data) =>
  withTransaction(async (client) => {
    if (typeof data.activo !== 'boolean') throw AppError.badRequest('Estado no válido');
    const actual = await buscar(client, id);
    if (!actual) throw AppError.notFound('El paciente no existe');
    if (actual.activo === data.activo) {
      throw AppError.badRequest(data.activo ? 'El paciente ya está activo' : 'El paciente ya está dado de baja');
    }

    if (!data.activo) {
      const motivo = v.texto(data.motivo);
      if (!motivo || motivo.length < 3) {
        throw AppError.badRequest('Indicá el motivo de la baja', { campos: { motivo: 'Indicá el motivo de la baja' } });
      }
      const futuros = await client.query(
        `${SELECT_TURNO_RESUMEN} WHERE t.paciente_id = $1 AND ${SQL_ACTIVO_FUTURO} ORDER BY t.fecha, t.hora_inicio`,
        [actual.id]
      );
      if (futuros.rows.length && data.confirmar !== true) {
        throw AppError.conflict(`Tiene ${futuros.rows.length} turnos futuros`, {
          code: 'REQUIERE_CONFIRMACION',
          turnos: futuros.rows,
        });
      }
      await cancelarTurnos(client, futuros.rows.map((f) => f.id), {
        motivo: 'Paciente dado de baja',
        canceladoPor: 'sistema',
        usuarioId: user.id,
      });
      await client.query(
        `UPDATE pacientes SET activo = false, motivo_baja = $1, fecha_baja = now(), baja_por = $2,
                fecha_modificacion = now(), modificado_por = $2 WHERE id = $3`,
        [motivo.slice(0, 200), user.id, actual.id]
      );
    } else {
      await client.query(
        `UPDATE pacientes SET activo = true, motivo_baja = NULL, fecha_baja = NULL, baja_por = NULL,
                fecha_modificacion = now(), modificado_por = $1 WHERE id = $2`,
        [user.id, actual.id]
      );
    }
    return buscar(client, actual.id);
  });

/** Historial de turnos del paciente (HU39). El profesional ve solo los suyos. */
const historialTurnos = async (user, id, query = {}) => {
  const paciente = await obtener(user, id);
  const propio = profesionalPropio(user);
  const condiciones = ['t.paciente_id = $1'];
  const params = [paciente.id];
  if (propio) {
    params.push(propio);
    condiciones.push(`t.profesional_id = $${params.length}`);
  }
  const base = [...condiciones];
  const baseParams = [...params];

  const estados = String(query.estado || '').split(',').filter(Boolean);
  if (estados.length) {
    params.push(estados);
    condiciones.push(`t.estado = ANY($${params.length}::text[])`);
  }
  if (v.fecha(query.desde)) {
    params.push(v.fecha(query.desde));
    condiciones.push(`t.fecha >= $${params.length}`);
  }
  if (v.fecha(query.hasta)) {
    params.push(v.fecha(query.hasta));
    condiciones.push(`t.fecha <= $${params.length}`);
  }

  const [turnos, resumen] = await Promise.all([
    pool.query(`${SELECT_TURNO} WHERE ${condiciones.join(' AND ')} ORDER BY t.fecha DESC, t.hora_inicio DESC`, params),
    pool.query(
      `SELECT count(*) FILTER (WHERE t.estado = 'atendido') AS atendidos,
              count(*) FILTER (WHERE t.estado = 'ausente') AS ausentes,
              count(*) FILTER (WHERE t.estado = 'cancelado') AS cancelados,
              count(*) FILTER (WHERE t.estado IN ('pendiente', 'confirmado')) AS activos,
              count(*) AS total
         FROM turnos t WHERE ${base.join(' AND ')}`,
      baseParams
    ),
  ]);
  return { resumen: resumen.rows[0], turnos: turnos.rows };
};

module.exports = { listar, obtener, crear, actualizar, cambiarEstado, historialTurnos };
