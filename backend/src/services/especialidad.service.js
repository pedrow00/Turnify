const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const v = require('../utils/validators');
const { profesionalPropio } = require('../middlewares/auth');
const { SQL_ACTIVO_FUTURO } = require('./turnoComun');

const SELECT_ESPECIALIDAD = `
  SELECT e.id, e.nombre, e.descripcion, e.activo, e.fecha_creacion, e.fecha_baja,
    (SELECT count(*) FROM profesional_especialidades pe JOIN profesionales p ON p.id = pe.profesional_id
      WHERE pe.especialidad_id = e.id AND p.activo) AS profesionales_activos,
    COALESCE((SELECT json_agg(json_build_object('id', c.id, 'numero', c.numero) ORDER BY c.numero)
                FROM consultorio_especialidades ce JOIN consultorios c ON c.id = ce.consultorio_id
               WHERE ce.especialidad_id = e.id AND c.activo), '[]') AS consultorios
  FROM especialidades e
`;

/**
 * Listado (HU6). Con para_turnos=true devuelve solo especialidades activas con
 * al menos un profesional activo (criterio 4). El profesional ve solo las suyas.
 */
const listar = async (user, query = {}) => {
  const condiciones = [];
  const params = [];
  const propio = profesionalPropio(user);
  if (propio) {
    params.push(propio);
    condiciones.push(`EXISTS (SELECT 1 FROM profesional_especialidades x WHERE x.especialidad_id = e.id AND x.profesional_id = $${params.length})`);
  }
  if (query.para_turnos === 'true') {
    condiciones.push(`e.activo AND EXISTS (SELECT 1 FROM profesional_especialidades x JOIN profesionales p ON p.id = x.profesional_id
                        WHERE x.especialidad_id = e.id AND p.activo)`);
  } else if (query.activo === 'true' || query.activo === 'false') {
    params.push(query.activo === 'true');
    condiciones.push(`e.activo = $${params.length}`);
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const result = await pool.query(`${SELECT_ESPECIALIDAD} ${where} ORDER BY e.activo DESC, e.nombre`, params);
  return result.rows;
};

/** Detalle con los profesionales que la atienden (HU6 criterio 2). */
const obtener = async (user, id) => {
  const especialidadId = v.entero(id);
  const result = await pool.query(`${SELECT_ESPECIALIDAD} WHERE e.id = $1`, [especialidadId]);
  if (!result.rows[0]) throw AppError.notFound('La especialidad no existe');
  const profesionales = await pool.query(
    `SELECT p.id, p.nombre, p.apellido, p.activo, pe.matricula, pe.es_principal
       FROM profesional_especialidades pe JOIN profesionales p ON p.id = pe.profesional_id
      WHERE pe.especialidad_id = $1 ORDER BY p.activo DESC, lower(p.apellido)`,
    [especialidadId]
  );
  return { ...result.rows[0], profesionales: profesionales.rows };
};

const leerDatos = (data) => {
  const nombre = v.texto(data.nombre);
  if (!nombre) throw AppError.badRequest('El nombre es obligatorio', { campos: { nombre: 'El nombre es obligatorio' } });
  if (nombre.length > 100) {
    throw AppError.badRequest('El nombre no puede superar los 100 caracteres', { campos: { nombre: 'Máximo 100 caracteres' } });
  }
  const descripcion = v.texto(data.descripcion);
  return { nombre, descripcion: descripcion ? descripcion.slice(0, 255) : null };
};

/** Duplicado sin distinguir mayusculas, tildes ni espacios (HU5 criterio 2). */
const verificarDuplicado = async (client, nombre, excluirId = null) => {
  const r = await client.query(
    'SELECT 1 FROM especialidades WHERE normalizar_texto(nombre) = normalizar_texto($1) AND ($2::int IS NULL OR id <> $2)',
    [nombre, excluirId]
  );
  if (r.rows.length) {
    throw AppError.conflict('La especialidad ya está registrada', { campos: { nombre: 'La especialidad ya está registrada' } });
  }
};

const crear = (user, data) =>
  withTransaction(async (client) => {
    const datos = leerDatos(data);
    await verificarDuplicado(client, datos.nombre);
    const r = await client.query('INSERT INTO especialidades (nombre, descripcion) VALUES ($1, $2) RETURNING id', [
      datos.nombre,
      datos.descripcion,
    ]);
    const creada = await client.query(`${SELECT_ESPECIALIDAD} WHERE e.id = $1`, [r.rows[0].id]);
    return creada.rows[0];
  });

const actualizar = (user, id, data) =>
  withTransaction(async (client) => {
    const especialidadId = v.entero(id);
    const actual = await client.query('SELECT id FROM especialidades WHERE id = $1', [especialidadId]);
    if (!actual.rows[0]) throw AppError.notFound('La especialidad no existe');
    const datos = leerDatos(data);
    await verificarDuplicado(client, datos.nombre, especialidadId);
    await client.query(
      'UPDATE especialidades SET nombre = $1, descripcion = $2, fecha_modificacion = now() WHERE id = $3',
      [datos.nombre, datos.descripcion, especialidadId]
    );
    const r = await client.query(`${SELECT_ESPECIALIDAD} WHERE e.id = $1`, [especialidadId]);
    return r.rows[0];
  });

/** Desactivar solo si no esta en uso (HU38 criterios 2 y 3). */
const cambiarEstado = (user, id, data) =>
  withTransaction(async (client) => {
    if (typeof data.activo !== 'boolean') throw AppError.badRequest('Estado no válido');
    const especialidadId = v.entero(id);
    const actual = await client.query('SELECT id FROM especialidades WHERE id = $1', [especialidadId]);
    if (!actual.rows[0]) throw AppError.notFound('La especialidad no existe');

    if (!data.activo) {
      const uso = await client.query(
        `SELECT
           (SELECT count(*) FROM profesional_especialidades pe JOIN profesionales p ON p.id = pe.profesional_id
             WHERE pe.especialidad_id = $1 AND p.activo) AS profesionales,
           (SELECT count(*) FROM turnos t WHERE t.especialidad_id = $1 AND ${SQL_ACTIVO_FUTURO}) AS turnos`,
        [especialidadId]
      );
      const { profesionales, turnos } = uso.rows[0];
      if (profesionales > 0 || turnos > 0) {
        throw AppError.conflict(
          `La especialidad está en uso por ${profesionales} profesionales y ${turnos} turnos futuros`
        );
      }
    }
    await client.query(
      `UPDATE especialidades SET activo = $1, fecha_baja = CASE WHEN $1 THEN NULL ELSE now() END,
              fecha_modificacion = now() WHERE id = $2`,
      [data.activo, especialidadId]
    );
    const r = await client.query(`${SELECT_ESPECIALIDAD} WHERE e.id = $1`, [especialidadId]);
    return r.rows[0];
  });

module.exports = { listar, obtener, crear, actualizar, cambiarEstado };
