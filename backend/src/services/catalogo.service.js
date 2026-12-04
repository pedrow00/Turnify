const pool = require('../config/db');
const { AppError, ValidationErrors } = require('../utils/errors');
const v = require('../utils/validators');
const { SELECT_TURNO_RESUMEN } = require('./turnoComun');

// ---------------------------------------------------------------------------
// Obras sociales
// ---------------------------------------------------------------------------

const listarObrasSociales = async (query = {}) => {
  const soloActivas = query.activo === 'true';
  const r = await pool.query(
    `SELECT o.id, o.nombre, o.activo,
            (SELECT count(*) FROM paciente_obras_sociales pos JOIN pacientes p ON p.id = pos.paciente_id
              WHERE pos.obra_social_id = o.id AND p.activo) AS pacientes
       FROM obras_sociales o ${soloActivas ? 'WHERE o.activo' : ''}
      ORDER BY o.activo DESC, o.nombre`
  );
  return r.rows;
};

const leerNombre = (data) => {
  const nombre = v.texto(data.nombre);
  if (!nombre || nombre.length > 100) {
    throw AppError.badRequest('Ingresá el nombre (máximo 100 caracteres)', { campos: { nombre: 'Ingresá el nombre' } });
  }
  return nombre;
};

const verificarObraDuplicada = async (nombre, excluirId = null) => {
  const r = await pool.query(
    'SELECT 1 FROM obras_sociales WHERE normalizar_texto(nombre) = normalizar_texto($1) AND ($2::int IS NULL OR id <> $2)',
    [nombre, excluirId]
  );
  if (r.rows.length) throw AppError.conflict('La obra social ya está registrada', { campos: { nombre: 'Ya existe' } });
};

const crearObraSocial = async (data) => {
  const nombre = leerNombre(data);
  await verificarObraDuplicada(nombre);
  const r = await pool.query('INSERT INTO obras_sociales (nombre) VALUES ($1) RETURNING *', [nombre]);
  return r.rows[0];
};

const actualizarObraSocial = async (id, data) => {
  const nombre = leerNombre(data);
  await verificarObraDuplicada(nombre, v.entero(id));
  const r = await pool.query(
    'UPDATE obras_sociales SET nombre = $1, fecha_modificacion = now() WHERE id = $2 RETURNING *',
    [nombre, v.entero(id)]
  );
  if (!r.rows[0]) throw AppError.notFound('La obra social no existe');
  return r.rows[0];
};

const cambiarEstadoObraSocial = async (id, data) => {
  if (typeof data.activo !== 'boolean') throw AppError.badRequest('Estado no válido');
  const r = await pool.query(
    'UPDATE obras_sociales SET activo = $1, fecha_modificacion = now() WHERE id = $2 RETURNING *',
    [data.activo, v.entero(id)]
  );
  if (!r.rows[0]) throw AppError.notFound('La obra social no existe');
  return r.rows[0];
};

// ---------------------------------------------------------------------------
// Feriados (HU41)
// ---------------------------------------------------------------------------

const listarFeriados = async (query = {}) => {
  const desde = v.fecha(query.desde);
  const hasta = v.fecha(query.hasta);
  const r = await pool.query(
    `SELECT id, fecha, descripcion, fecha >= hoy_ar() AS futuro FROM feriados
      WHERE ($1::date IS NULL OR fecha >= $1) AND ($2::date IS NULL OR fecha <= $2)
      ORDER BY fecha`,
    [desde, hasta]
  );
  return r.rows;
};

/** Al guardar devuelve los turnos activos de ese dia para reprogramarlos (criterio 3). */
const crearFeriado = async (data) => {
  const errores = new ValidationErrors();
  const fecha = v.fecha(data.fecha);
  const descripcion = v.texto(data.descripcion);
  errores
    .check(fecha, 'fecha', 'Ingresá una fecha válida')
    .check(descripcion && descripcion.length <= 150, 'descripcion', 'Ingresá una descripción (máximo 150 caracteres)');
  errores.throwIfAny();

  const existe = await pool.query('SELECT 1 FROM feriados WHERE fecha = $1', [fecha]);
  if (existe.rows.length) throw AppError.conflict('Esa fecha ya está registrada', { campos: { fecha: 'Esa fecha ya está registrada' } });

  const r = await pool.query('INSERT INTO feriados (fecha, descripcion) VALUES ($1, $2) RETURNING *', [fecha, descripcion]);
  const afectados = await pool.query(
    `${SELECT_TURNO_RESUMEN} WHERE t.fecha = $1 AND t.estado IN ('pendiente', 'confirmado')
     ORDER BY t.hora_inicio`,
    [fecha]
  );
  return { feriado: r.rows[0], turnos_afectados: afectados.rows };
};

/** Solo se eliminan feriados de hoy en adelante (criterio 5). */
const eliminarFeriado = async (id) => {
  const r = await pool.query('SELECT id, fecha >= hoy_ar() AS futuro FROM feriados WHERE id = $1', [v.entero(id)]);
  if (!r.rows[0]) throw AppError.notFound('El feriado no existe');
  if (!r.rows[0].futuro) throw AppError.badRequest('No se pueden eliminar feriados pasados');
  await pool.query('DELETE FROM feriados WHERE id = $1', [r.rows[0].id]);
  return { eliminado: true };
};

module.exports = {
  listarObrasSociales,
  crearObraSocial,
  actualizarObraSocial,
  cambiarEstadoObraSocial,
  listarFeriados,
  crearFeriado,
  eliminarFeriado,
};
