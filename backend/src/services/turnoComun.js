/**
 * Piezas de turnos que usan varios servicios: el SELECT con sus relaciones,
 * el historial (RN-11) y la cancelacion en bloque (al inhabilitar un
 * profesional, dar de baja un paciente o cargar una indisponibilidad).
 */

const ESTADOS = Object.freeze({
  PENDIENTE: 'pendiente',
  CONFIRMADO: 'confirmado',
  ATENDIDO: 'atendido',
  AUSENTE: 'ausente',
  CANCELADO: 'cancelado',
});

const ESTADOS_ACTIVOS = [ESTADOS.PENDIENTE, ESTADOS.CONFIRMADO];

/** Condicion SQL de turno activo (RN-08) y futuro, sobre el alias t. */
const SQL_ACTIVO_FUTURO = `t.estado IN ('pendiente', 'confirmado') AND (t.fecha + t.hora_inicio) > ahora_ar()`;

const SELECT_TURNO = `
  SELECT t.id, t.fecha,
         to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio,
         to_char(t.hora_fin, 'HH24:MI') AS hora_fin,
         t.estado, t.motivo_consulta, t.motivo_cancelacion, t.cancelado_por,
         t.paciente_id, t.profesional_id, t.consultorio_id, t.especialidad_id,
         t.fecha_creacion, t.fecha_modificacion,
         json_build_object('id', pa.id, 'nombre', pa.nombre, 'apellido', pa.apellido,
                           'dni', pa.dni, 'telefono', pa.telefono, 'email', pa.email,
                           'activo', pa.activo) AS paciente,
         json_build_object('id', pr.id, 'nombre', pr.nombre, 'apellido', pr.apellido,
                           'activo', pr.activo) AS profesional,
         json_build_object('id', c.id, 'numero', c.numero, 'piso', c.piso,
                           'ubicacion', c.ubicacion) AS consultorio,
         json_build_object('id', e.id, 'nombre', e.nombre) AS especialidad,
         (t.fecha + t.hora_inicio) > ahora_ar() AS es_futuro,
         CASE WHEN cu.id IS NULL THEN NULL ELSE cu.nombre || ' ' || cu.apellido END AS creado_por_nombre,
         CASE WHEN mu.id IS NULL THEN NULL ELSE mu.nombre || ' ' || mu.apellido END AS modificado_por_nombre
    FROM turnos t
    JOIN pacientes pa ON pa.id = t.paciente_id
    JOIN profesionales pr ON pr.id = t.profesional_id
    JOIN consultorios c ON c.id = t.consultorio_id
    JOIN especialidades e ON e.id = t.especialidad_id
    LEFT JOIN usuarios cu ON cu.id = t.creado_por
    LEFT JOIN usuarios mu ON mu.id = t.modificado_por
`;

/** Resumen corto de un turno para listas de "turnos afectados". */
const SELECT_TURNO_RESUMEN = `
  SELECT t.id, t.fecha, to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio,
         to_char(t.hora_fin, 'HH24:MI') AS hora_fin, t.estado,
         pa.nombre || ' ' || pa.apellido AS paciente,
         pr.nombre || ' ' || pr.apellido AS profesional,
         e.nombre AS especialidad, c.numero AS consultorio
    FROM turnos t
    JOIN pacientes pa ON pa.id = t.paciente_id
    JOIN profesionales pr ON pr.id = t.profesional_id
    JOIN especialidades e ON e.id = t.especialidad_id
    JOIN consultorios c ON c.id = t.consultorio_id
`;

const registrarHistorial = (
  client,
  { turnoId, accion, usuarioId = null, anterior = null, nuevo = null, detalle = null }
) =>
  client.query(
    `INSERT INTO turno_historial (turno_id, accion, usuario_id, valor_anterior, valor_nuevo, detalle)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      turnoId,
      accion,
      usuarioId,
      anterior ? JSON.stringify(anterior) : null,
      nuevo ? JSON.stringify(nuevo) : null,
      detalle,
    ]
  );

/**
 * Cancela en bloque los turnos indicados (deben estar activos) y deja el
 * historial de cada uno. Devuelve la cantidad cancelada.
 */
const cancelarTurnos = async (client, turnoIds, { motivo, canceladoPor, usuarioId }) => {
  if (!turnoIds.length) return 0;
  const result = await client.query(
    `WITH previos AS (
       SELECT id, estado FROM turnos
        WHERE id = ANY($1::int[]) AND estado IN ('pendiente', 'confirmado')
        FOR UPDATE
     )
     UPDATE turnos t
        SET estado = 'cancelado', motivo_cancelacion = $2, cancelado_por = $3,
            modificado_por = $4, fecha_modificacion = now()
       FROM previos
      WHERE t.id = previos.id
      RETURNING t.id, previos.estado AS estado_anterior`,
    [turnoIds, motivo, canceladoPor, usuarioId]
  );
  for (const fila of result.rows) {
    await registrarHistorial(client, {
      turnoId: fila.id,
      accion: 'cancelacion',
      usuarioId,
      anterior: { estado: fila.estado_anterior },
      nuevo: { estado: 'cancelado' },
      detalle: `${motivo} (solicitado por: ${canceladoPor})`,
    });
  }
  return result.rowCount;
};

module.exports = {
  ESTADOS,
  ESTADOS_ACTIVOS,
  SQL_ACTIVO_FUTURO,
  SELECT_TURNO,
  SELECT_TURNO_RESUMEN,
  registrarHistorial,
  cancelarTurnos,
};
