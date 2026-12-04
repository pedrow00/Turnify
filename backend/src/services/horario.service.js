const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError, ValidationErrors } = require('../utils/errors');
const v = require('../utils/validators');
const t = require('../utils/tiempo');
const { profesionalPropio } = require('../middlewares/auth');
const { SELECT_TURNO_RESUMEN, cancelarTurnos } = require('./turnoComun');

/**
 * Horarios de atencion (HU15 a HU18) e indisponibilidades (HU37).
 * El profesional gestiona solo los suyos; admin y secretaria, los de cualquiera.
 */

const resolverProfesional = async (client, user, profesionalIdPedido) => {
  const propio = profesionalPropio(user);
  const id = propio ?? v.entero(profesionalIdPedido);
  if (!id) throw AppError.badRequest('Elegí un profesional', { campos: { profesional_id: 'Elegí un profesional' } });
  const result = await client.query(
    'SELECT id, nombre, apellido, activo, duracion_turno FROM profesionales WHERE id = $1',
    [id]
  );
  if (!result.rows[0]) throw AppError.notFound('El profesional no existe');
  return result.rows[0];
};

const SELECT_HORARIO = `
  SELECT h.id, h.profesional_id, h.consultorio_id, h.dia_semana,
         to_char(h.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(h.hora_fin, 'HH24:MI') AS hora_fin,
         c.numero AS consultorio, c.activo AS consultorio_activo
    FROM horarios_profesionales h JOIN consultorios c ON c.id = h.consultorio_id
`;

const listar = async (user, query) => {
  const profesional = await resolverProfesional(pool, user, query.profesional_id);
  const result = await pool.query(`${SELECT_HORARIO} WHERE h.profesional_id = $1 ORDER BY h.dia_semana, h.hora_inicio`, [
    profesional.id,
  ]);
  return { profesional, horarios: result.rows };
};

const buscarHorario = async (client, user, id) => {
  const result = await client.query(`${SELECT_HORARIO} WHERE h.id = $1`, [v.entero(id)]);
  const horario = result.rows[0];
  const propio = profesionalPropio(user);
  if (!horario || (propio && horario.profesional_id !== propio)) throw AppError.notFound('La franja no existe');
  return horario;
};

const leerFranja = (data) => {
  const errores = new ValidationErrors();
  const franja = {
    dia_semana: Number(data.dia_semana),
    hora_inicio: v.hora(data.hora_inicio),
    hora_fin: v.hora(data.hora_fin),
    consultorio_id: v.entero(data.consultorio_id),
  };
  errores
    .check(Number.isInteger(franja.dia_semana) && franja.dia_semana >= 1 && franja.dia_semana <= 6, 'dia_semana', 'Elegí un día de lunes a sábado')
    .check(franja.hora_inicio, 'hora_inicio', 'Ingresá la hora de inicio')
    .check(franja.hora_fin, 'hora_fin', 'Ingresá la hora de fin')
    .check(franja.consultorio_id, 'consultorio_id', 'Elegí un consultorio asignado');
  if (franja.hora_inicio && franja.hora_fin && t.aMinutos(franja.hora_fin) <= t.aMinutos(franja.hora_inicio)) {
    errores.add('hora_fin', 'La hora de fin debe ser posterior a la de inicio');
  }
  errores.throwIfAny();
  return franja;
};

/** Reglas de HU15: consultorio asignado, sin superposicion propia ni del consultorio. */
const validarFranja = async (client, profesional, franja, excluirId = null) => {
  if (!profesional.activo) throw AppError.badRequest('El profesional está inhabilitado');

  const asignado = await client.query(
    `SELECT c.numero, c.activo FROM profesional_consultorios pc JOIN consultorios c ON c.id = pc.consultorio_id
      WHERE pc.profesional_id = $1 AND pc.consultorio_id = $2`,
    [profesional.id, franja.consultorio_id]
  );
  if (!asignado.rows[0]) {
    throw AppError.badRequest('El consultorio no está asignado al profesional', {
      campos: { consultorio_id: 'El consultorio no está asignado al profesional' },
    });
  }
  if (!asignado.rows[0].activo) throw AppError.badRequest(`El consultorio ${asignado.rows[0].numero} está dado de baja`);

  const propia = await client.query(
    `SELECT to_char(hora_inicio, 'HH24:MI') AS hora_inicio, to_char(hora_fin, 'HH24:MI') AS hora_fin
       FROM horarios_profesionales
      WHERE profesional_id = $1 AND dia_semana = $2 AND ($5::int IS NULL OR id <> $5)
        AND hora_inicio < $4::time AND $3::time < hora_fin
      LIMIT 1`,
    [profesional.id, franja.dia_semana, franja.hora_inicio, franja.hora_fin, excluirId]
  );
  if (propia.rows[0]) {
    const msg = `Se superpone con la franja de ${propia.rows[0].hora_inicio} a ${propia.rows[0].hora_fin}`;
    throw AppError.conflict(msg, { campos: { hora_inicio: msg } });
  }

  const ajena = await client.query(
    `SELECT p.nombre || ' ' || p.apellido AS profesional, c.numero
       FROM horarios_profesionales h
       JOIN profesionales p ON p.id = h.profesional_id AND p.activo
       JOIN consultorios c ON c.id = h.consultorio_id
      WHERE h.consultorio_id = $1 AND h.dia_semana = $2 AND h.profesional_id <> $5
        AND h.hora_inicio < $4::time AND $3::time < h.hora_fin
      LIMIT 1`,
    [franja.consultorio_id, franja.dia_semana, franja.hora_inicio, franja.hora_fin, profesional.id]
  );
  if (ajena.rows[0]) {
    const msg = `El consultorio ${ajena.rows[0].numero} está ocupado por ${ajena.rows[0].profesional} en ese horario`;
    throw AppError.conflict(msg, { campos: { consultorio_id: msg } });
  }
};

/** Aviso de minutos sin usar (HU15 criterio 4): no bloquea el guardado. */
const advertenciaDuracion = (profesional, franja) => {
  const total = t.aMinutos(franja.hora_fin) - t.aMinutos(franja.hora_inicio);
  const sobrante = total % profesional.duracion_turno;
  return sobrante
    ? `Con turnos de ${profesional.duracion_turno} minutos quedan ${sobrante} minutos sin usar en esta franja`
    : null;
};

/**
 * Turnos activos futuros del profesional que quedarian fuera de sus franjas
 * si las franjas fueran `franjasNuevas` (HU17 criterio 2, HU18 criterio 2).
 */
const turnosFueraDeFranjas = async (client, profesionalId, franjasNuevas) => {
  const result = await client.query(
    `${SELECT_TURNO_RESUMEN}
      WHERE t.profesional_id = $1 AND t.estado IN ('pendiente', 'confirmado')
        AND (t.fecha + t.hora_inicio) > ahora_ar()
      ORDER BY t.fecha, t.hora_inicio`,
    [profesionalId]
  );
  return result.rows.filter((turno) => {
    const dia = t.diaSemanaIso(turno.fecha);
    return !franjasNuevas.some(
      (f) =>
        f.dia_semana === dia &&
        t.aMinutos(f.hora_inicio) <= t.aMinutos(turno.hora_inicio) &&
        t.aMinutos(turno.hora_fin) <= t.aMinutos(f.hora_fin)
    );
  });
};

const franjasDelProfesional = async (client, profesionalId) => {
  const result = await client.query(
    `SELECT id, dia_semana, to_char(hora_inicio, 'HH24:MI') AS hora_inicio, to_char(hora_fin, 'HH24:MI') AS hora_fin
       FROM horarios_profesionales WHERE profesional_id = $1`,
    [profesionalId]
  );
  return result.rows;
};

const crear = (user, data) =>
  withTransaction(async (client) => {
    const profesional = await resolverProfesional(client, user, data.profesional_id);
    const franja = leerFranja(data);
    await validarFranja(client, profesional, franja);
    const result = await client.query(
      `INSERT INTO horarios_profesionales (profesional_id, consultorio_id, dia_semana, hora_inicio, hora_fin)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [profesional.id, franja.consultorio_id, franja.dia_semana, franja.hora_inicio, franja.hora_fin]
    );
    const creado = await client.query(`${SELECT_HORARIO} WHERE h.id = $1`, [result.rows[0].id]);
    return { horario: creado.rows[0], advertencia: advertenciaDuracion(profesional, franja) };
  });

const actualizar = (user, id, data) =>
  withTransaction(async (client) => {
    const actual = await buscarHorario(client, user, id);
    const profesional = await resolverProfesional(client, user, actual.profesional_id);
    const franja = leerFranja({ ...actual, ...data });
    await validarFranja(client, profesional, franja, actual.id);

    const franjas = (await franjasDelProfesional(client, profesional.id)).map((f) =>
      f.id === actual.id ? { ...f, ...franja } : f
    );
    const afuera = await turnosFueraDeFranjas(client, profesional.id, franjas);
    if (afuera.length) {
      throw AppError.conflict(`${afuera.length} turnos futuros quedan fuera del nuevo horario`, {
        code: 'TURNOS_AFECTADOS',
        turnos: afuera,
      });
    }

    await client.query(
      `UPDATE horarios_profesionales SET dia_semana=$1, hora_inicio=$2, hora_fin=$3, consultorio_id=$4,
              fecha_modificacion=now() WHERE id=$5`,
      [franja.dia_semana, franja.hora_inicio, franja.hora_fin, franja.consultorio_id, actual.id]
    );
    const actualizado = await client.query(`${SELECT_HORARIO} WHERE h.id = $1`, [actual.id]);
    return { horario: actualizado.rows[0], advertencia: advertenciaDuracion(profesional, franja) };
  });

const eliminar = (user, id) =>
  withTransaction(async (client) => {
    const actual = await buscarHorario(client, user, id);
    const franjas = (await franjasDelProfesional(client, actual.profesional_id)).filter((f) => f.id !== actual.id);
    const afuera = await turnosFueraDeFranjas(client, actual.profesional_id, franjas);
    if (afuera.length) {
      throw AppError.conflict(`Hay ${afuera.length} turnos futuros en esta franja`, {
        code: 'TURNOS_AFECTADOS',
        turnos: afuera,
      });
    }
    await client.query('DELETE FROM horarios_profesionales WHERE id = $1', [actual.id]);
    return { eliminado: true };
  });

// ---------------------------------------------------------------------------
// Indisponibilidades (HU37)
// ---------------------------------------------------------------------------

const SELECT_INDISPONIBILIDAD = `
  SELECT i.id, i.profesional_id, i.fecha_desde, i.fecha_hasta,
         to_char(i.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(i.hora_fin, 'HH24:MI') AS hora_fin,
         i.motivo, i.fecha_creacion, i.fecha_desde > hoy_ar() AS editable,
         p.nombre || ' ' || p.apellido AS profesional
    FROM indisponibilidades i JOIN profesionales p ON p.id = i.profesional_id
`;

const listarIndisponibilidades = async (user, query) => {
  const propio = profesionalPropio(user);
  const condiciones = [];
  const params = [];
  const profesionalId = propio ?? v.entero(query.profesional_id);
  if (profesionalId) {
    params.push(profesionalId);
    condiciones.push(`i.profesional_id = $${params.length}`);
  }
  if (query.vigentes !== 'false') condiciones.push('i.fecha_hasta >= hoy_ar()');
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const result = await pool.query(`${SELECT_INDISPONIBILIDAD} ${where} ORDER BY i.fecha_desde, i.hora_inicio NULLS FIRST`, params);
  return result.rows;
};

const leerIndisponibilidad = (data) => {
  const errores = new ValidationErrors();
  const soloFranja = data.solo_franja === true;
  const datos = {
    fecha_desde: v.fecha(data.fecha_desde),
    fecha_hasta: soloFranja ? v.fecha(data.fecha_desde) : v.fecha(data.fecha_hasta),
    hora_inicio: soloFranja ? v.hora(data.hora_inicio) : null,
    hora_fin: soloFranja ? v.hora(data.hora_fin) : null,
    motivo: v.texto(data.motivo),
  };
  const hoy = t.ahoraArgentina().fecha;
  errores
    .check(datos.fecha_desde, 'fecha_desde', 'Ingresá la fecha de inicio')
    .check(datos.fecha_hasta, 'fecha_hasta', 'Ingresá la fecha de fin')
    .check(datos.motivo && datos.motivo.length >= 3, 'motivo', 'Indicá el motivo (al menos 3 caracteres)');
  if (datos.fecha_desde && datos.fecha_desde < hoy) errores.add('fecha_desde', 'No se puede cargar una fecha pasada');
  if (datos.fecha_desde && datos.fecha_hasta && datos.fecha_desde > datos.fecha_hasta) {
    errores.add('fecha_hasta', 'La fecha de fin debe ser igual o posterior a la de inicio');
  }
  if (soloFranja) {
    errores.check(datos.hora_inicio, 'hora_inicio', 'Ingresá la hora de inicio');
    errores.check(datos.hora_fin, 'hora_fin', 'Ingresá la hora de fin');
    if (datos.hora_inicio && datos.hora_fin && t.aMinutos(datos.hora_fin) <= t.aMinutos(datos.hora_inicio)) {
      errores.add('hora_fin', 'La hora de fin debe ser posterior a la de inicio');
    }
  }
  if (datos.motivo && datos.motivo.length > 200) errores.add('motivo', 'El motivo no puede superar los 200 caracteres');
  errores.throwIfAny();
  return datos;
};

/** Turnos activos que caen en el periodo (HU37 criterio 4). */
const turnosEnPeriodo = async (client, profesionalId, datos) => {
  const result = await client.query(
    `${SELECT_TURNO_RESUMEN}
      WHERE t.profesional_id = $1 AND t.estado IN ('pendiente', 'confirmado')
        AND (t.fecha + t.hora_inicio) > ahora_ar()
        AND t.fecha BETWEEN $2 AND $3
        AND ($4::time IS NULL OR (t.hora_inicio < $5::time AND $4::time < t.hora_fin))
      ORDER BY t.fecha, t.hora_inicio`,
    [profesionalId, datos.fecha_desde, datos.fecha_hasta, datos.hora_inicio, datos.hora_fin]
  );
  return result.rows;
};

/**
 * Si hay turnos afectados y no se confirmo la cancelacion, responde 409 con
 * la lista para que el usuario elija cancelarlos o volver a reprogramarlos.
 */
const resolverAfectados = async (client, user, profesionalId, datos, cancelar) => {
  const afectados = await turnosEnPeriodo(client, profesionalId, datos);
  if (afectados.length && cancelar !== true) {
    throw AppError.conflict(`Hay ${afectados.length} turnos en ese período`, {
      code: 'REQUIERE_CONFIRMACION',
      turnos: afectados,
    });
  }
  return cancelarTurnos(client, afectados.map((a) => a.id), {
    motivo: 'Indisponibilidad del profesional',
    canceladoPor: 'profesional',
    usuarioId: user.id,
  });
};

const crearIndisponibilidad = (user, data) =>
  withTransaction(async (client) => {
    const profesional = await resolverProfesional(client, user, data.profesional_id);
    if (!profesional.activo) throw AppError.badRequest('El profesional está inhabilitado');
    const datos = leerIndisponibilidad(data);
    const cancelados = await resolverAfectados(client, user, profesional.id, datos, data.cancelar_turnos);
    const result = await client.query(
      `INSERT INTO indisponibilidades (profesional_id, fecha_desde, fecha_hasta, hora_inicio, hora_fin, motivo, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [profesional.id, datos.fecha_desde, datos.fecha_hasta, datos.hora_inicio, datos.hora_fin, datos.motivo, user.id]
    );
    const creada = await client.query(`${SELECT_INDISPONIBILIDAD} WHERE i.id = $1`, [result.rows[0].id]);
    return { indisponibilidad: creada.rows[0], turnos_cancelados: cancelados };
  });

const buscarIndisponibilidad = async (client, user, id) => {
  const result = await client.query(`${SELECT_INDISPONIBILIDAD} WHERE i.id = $1`, [v.entero(id)]);
  const ind = result.rows[0];
  const propio = profesionalPropio(user);
  if (!ind || (propio && ind.profesional_id !== propio)) throw AppError.notFound('El período no existe');
  if (!ind.editable) throw AppError.badRequest('Solo se pueden modificar períodos que todavía no empezaron');
  return ind;
};

const actualizarIndisponibilidad = (user, id, data) =>
  withTransaction(async (client) => {
    const actual = await buscarIndisponibilidad(client, user, id);
    const datos = leerIndisponibilidad(data);
    const cancelados = await resolverAfectados(client, user, actual.profesional_id, datos, data.cancelar_turnos);
    await client.query(
      `UPDATE indisponibilidades SET fecha_desde=$1, fecha_hasta=$2, hora_inicio=$3, hora_fin=$4, motivo=$5,
              fecha_modificacion=now() WHERE id=$6`,
      [datos.fecha_desde, datos.fecha_hasta, datos.hora_inicio, datos.hora_fin, datos.motivo, actual.id]
    );
    const r = await client.query(`${SELECT_INDISPONIBILIDAD} WHERE i.id = $1`, [actual.id]);
    return { indisponibilidad: r.rows[0], turnos_cancelados: cancelados };
  });

const eliminarIndisponibilidad = (user, id) =>
  withTransaction(async (client) => {
    const actual = await buscarIndisponibilidad(client, user, id);
    await client.query('DELETE FROM indisponibilidades WHERE id = $1', [actual.id]);
    return { eliminado: true };
  });

module.exports = {
  listar,
  crear,
  actualizar,
  eliminar,
  listarIndisponibilidades,
  crearIndisponibilidad,
  actualizarIndisponibilidad,
  eliminarIndisponibilidad,
};
