const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError, ValidationErrors } = require('../utils/errors');
const v = require('../utils/validators');
const { profesionalPropio, esStaff } = require('../middlewares/auth');
const disponibilidad = require('./disponibilidad.service');
const {
  ESTADOS,
  ESTADOS_ACTIVOS,
  SELECT_TURNO,
  registrarHistorial,
} = require('./turnoComun');

const SOLICITANTES = ['paciente', 'profesional', 'clinica'];
const HORAS_CORRECCION_ASISTENCIA = 48;
const PAGE_SIZE = 50;

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

/** Filtros del listado (HU20 criterio 2). El profesional siempre queda filtrado. */
const armarFiltros = (user, query) => {
  const condiciones = [];
  const params = [];
  const add = (sql, valor) => {
    params.push(valor);
    condiciones.push(sql.replace('?', `$${params.length}`));
  };

  const propio = profesionalPropio(user);
  if (propio) add('t.profesional_id = ?', propio);
  else if (v.entero(query.profesional_id)) add('t.profesional_id = ?', v.entero(query.profesional_id));

  if (v.fecha(query.desde)) add('t.fecha >= ?', v.fecha(query.desde));
  if (v.fecha(query.hasta)) add('t.fecha <= ?', v.fecha(query.hasta));
  if (v.entero(query.especialidad_id)) add('t.especialidad_id = ?', v.entero(query.especialidad_id));
  if (v.entero(query.paciente_id)) add('t.paciente_id = ?', v.entero(query.paciente_id));
  if (v.entero(query.consultorio_id)) add('t.consultorio_id = ?', v.entero(query.consultorio_id));

  const estados = String(query.estado || '')
    .split(',')
    .map((e) => e.trim())
    .filter((e) => Object.values(ESTADOS).includes(e));
  if (estados.length) add('t.estado = ANY(?::text[])', estados);

  const paciente = String(query.paciente || '').trim().toLowerCase();
  if (paciente) {
    params.push(`%${paciente}%`);
    const i = params.length;
    condiciones.push(
      `(pa.dni LIKE $${i} OR lower(pa.nombre || ' ' || pa.apellido) LIKE $${i}
        OR lower(pa.apellido || ' ' || pa.nombre) LIKE $${i})`
    );
  }

  return { where: condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '', params };
};

/** Listado paginado de a 50 (HU20). Con todos=true devuelve hasta 2000 (agenda, export). */
const listar = async (user, query = {}) => {
  const { where, params } = armarFiltros(user, query);
  const todos = query.todos === 'true';
  const pageSize = todos ? 2000 : PAGE_SIZE;
  const page = Math.max(1, Number(query.page) || 1);
  const orden = query.orden === 'desc' ? 'DESC' : 'ASC';

  const [items, total] = await Promise.all([
    pool.query(
      `${SELECT_TURNO} ${where}
       ORDER BY t.fecha ${orden}, t.hora_inicio ${orden}, t.id
       LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      params
    ),
    pool.query(
      `SELECT count(*) AS total FROM turnos t JOIN pacientes pa ON pa.id = t.paciente_id ${where}`,
      params
    ),
  ]);

  return { items: items.rows, total: total.rows[0].total, page, page_size: pageSize };
};

const buscarTurno = async (client, id, { bloquear = false } = {}) => {
  const turnoId = v.entero(id);
  if (!turnoId) throw AppError.notFound('El turno no existe');
  const result = await client.query(
    `SELECT t.*, to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio_txt,
            to_char(t.hora_fin, 'HH24:MI') AS hora_fin_txt,
            (t.fecha + t.hora_inicio) > ahora_ar() AS es_futuro,
            (t.fecha + t.hora_inicio) + make_interval(hours => $2) > ahora_ar() AS dentro_correccion
       FROM turnos t WHERE t.id = $1 ${bloquear ? 'FOR UPDATE' : ''}`,
    [turnoId, HORAS_CORRECCION_ASISTENCIA]
  );
  return result.rows[0] ?? null;
};

/**
 * Turno para una accion: verifica que exista y que el profesional solo opere
 * sobre los suyos. Para lectura responde 404 (no revela que existe); para
 * modificar responde 403 (HU21 criterio 6).
 */
const turnoAccesible = async (client, user, id, { paraModificar = false, bloquear = false } = {}) => {
  const turno = await buscarTurno(client, id, { bloquear });
  if (!turno) throw AppError.notFound('El turno no existe');
  const propio = profesionalPropio(user);
  if (propio && turno.profesional_id !== propio) {
    if (paraModificar) throw AppError.forbidden('Solo podés gestionar tus propios turnos');
    throw AppError.notFound('El turno no existe');
  }
  return turno;
};

const historial = async (client, turnoId) => {
  const result = await client.query(
    `SELECT h.id, h.accion, h.valor_anterior, h.valor_nuevo, h.detalle, h.fecha,
            CASE WHEN u.id IS NULL THEN 'Sistema' ELSE u.nombre || ' ' || u.apellido END AS usuario
       FROM turno_historial h LEFT JOIN usuarios u ON u.id = h.usuario_id
      WHERE h.turno_id = $1
      ORDER BY h.fecha DESC, h.id DESC`,
    [turnoId]
  );
  return result.rows;
};

/** Detalle completo con historial y acciones permitidas (HU20 criterio 3, HU44). */
const obtener = async (user, id) => {
  const turno = await turnoAccesible(pool, user, id);
  const result = await pool.query(`${SELECT_TURNO} WHERE t.id = $1`, [turno.id]);
  const detalle = result.rows[0];
  return {
    ...detalle,
    acciones: accionesPermitidas(user, turno),
    historial: await historial(pool, turno.id),
  };
};

/** Que puede hacer el usuario con el turno segun su estado (HU24 criterio 5). */
const accionesPermitidas = (user, turno) => {
  const activo = ESTADOS_ACTIVOS.includes(turno.estado);
  const finalCorregible =
    esStaff(user) &&
    [ESTADOS.ATENDIDO, ESTADOS.AUSENTE].includes(turno.estado) &&
    turno.dentro_correccion;
  return {
    reprogramar: activo && turno.es_futuro,
    editar_motivo: activo && turno.es_futuro,
    confirmar: turno.estado === ESTADOS.PENDIENTE && turno.es_futuro,
    cancelar: activo && turno.es_futuro,
    marcar_asistencia: activo && !turno.es_futuro,
    corregir_asistencia: Boolean(finalCorregible),
  };
};

// ---------------------------------------------------------------------------
// Alta y reprogramacion
// ---------------------------------------------------------------------------

const leerDatosTurno = (data) => {
  const errores = new ValidationErrors();
  const datos = {
    paciente_id: v.entero(data.paciente_id),
    especialidad_id: v.entero(data.especialidad_id),
    profesional_id: v.entero(data.profesional_id),
    fecha: v.fecha(data.fecha),
    hora_inicio: v.hora(data.hora_inicio),
    motivo_consulta: v.texto(data.motivo_consulta),
    consultorio_id: v.entero(data.consultorio_id),
  };
  errores
    .check(datos.paciente_id, 'paciente_id', 'Elegí el paciente')
    .check(datos.especialidad_id, 'especialidad_id', 'Elegí la especialidad')
    .check(datos.profesional_id, 'profesional_id', 'Elegí el profesional')
    .check(datos.fecha, 'fecha', 'Elegí la fecha')
    .check(datos.hora_inicio, 'hora_inicio', 'Elegí el horario')
    .check(datos.motivo_consulta, 'motivo_consulta', 'Ingresá el motivo de consulta');
  if (datos.motivo_consulta && datos.motivo_consulta.length > 500) {
    errores.add('motivo_consulta', 'El motivo no puede superar los 500 caracteres');
  }
  errores.throwIfAny();
  return datos;
};

/** Verifica paciente, profesional y especialidad activos (RN-06). */
const verificarParticipantes = async (client, { paciente_id, profesional_id, especialidad_id }) => {
  const result = await client.query(
    `SELECT
       (SELECT activo FROM pacientes WHERE id = $1) AS paciente_activo,
       (SELECT activo FROM profesionales WHERE id = $2) AS profesional_activo,
       (SELECT activo FROM especialidades WHERE id = $3) AS especialidad_activa`,
    [paciente_id, profesional_id, especialidad_id]
  );
  const r = result.rows[0];
  if (r.paciente_activo === null) throw AppError.badRequest('El paciente no existe');
  if (!r.paciente_activo) throw AppError.badRequest('El paciente está dado de baja y no puede recibir turnos');
  if (r.profesional_activo === null) throw AppError.badRequest('El profesional no existe');
  if (!r.profesional_activo) throw AppError.badRequest('El profesional está inhabilitado');
  if (r.especialidad_activa === null) throw AppError.badRequest('La especialidad no existe');
  if (!r.especialidad_activa) throw AppError.badRequest('La especialidad está desactivada');
};

const validarHorarioTurno = async (client, datos, { excluirTurnoId = null, consultorioPreferido = null } = {}) => {
  const ctx = await disponibilidad.cargarContexto(client, {
    profesionalIds: [datos.profesional_id],
    desde: datos.fecha,
    hasta: datos.fecha,
  });
  ctx.turnosPaciente = await disponibilidad.cargarTurnosPaciente(client, datos.paciente_id, datos.fecha);
  return disponibilidad.validarHorario(ctx, {
    profesionalId: datos.profesional_id,
    pacienteId: datos.paciente_id,
    especialidadId: datos.especialidad_id,
    fecha: datos.fecha,
    horaInicio: datos.hora_inicio,
    excluirTurnoId,
    consultorioPreferido,
  });
};

/** Alta de turno (HU19). Siempre nace en estado Pendiente. */
const crear = async (user, data) => {
  const datos = leerDatosTurno(data);
  const propio = profesionalPropio(user);
  if (propio && datos.profesional_id !== propio) {
    throw AppError.forbidden('Solo podés dar turnos en tu propia agenda');
  }
  // Solo administracion y secretaria pueden elegir el consultorio (RN-10).
  const consultorioPreferido = esStaff(user) ? datos.consultorio_id : null;

  return withTransaction(async (client) => {
    await verificarParticipantes(client, datos);
    const horario = await validarHorarioTurno(client, datos, { consultorioPreferido });

    const result = await client.query(
      `INSERT INTO turnos (fecha, hora_inicio, hora_fin, paciente_id, profesional_id, consultorio_id,
                           especialidad_id, estado, motivo_consulta, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pendiente', $8, $9)
       RETURNING id`,
      [
        datos.fecha,
        horario.hora_inicio,
        horario.hora_fin,
        datos.paciente_id,
        datos.profesional_id,
        horario.consultorio_id,
        datos.especialidad_id,
        datos.motivo_consulta,
        user.id,
      ]
    );
    const turnoId = result.rows[0].id;
    await registrarHistorial(client, {
      turnoId,
      accion: 'alta',
      usuarioId: user.id,
      nuevo: {
        fecha: datos.fecha,
        hora_inicio: horario.hora_inicio,
        estado: ESTADOS.PENDIENTE,
        profesional_id: datos.profesional_id,
        consultorio_id: horario.consultorio_id,
      },
    });
    const creado = await client.query(`${SELECT_TURNO} WHERE t.id = $1`, [turnoId]);
    return creado.rows[0];
  });
};

/**
 * Reprogramar o modificar (HU21). Si solo cambia el motivo, no se revalida el
 * horario ni cambia el estado; si cambia fecha, hora, profesional o
 * especialidad, se revalida todo y el turno vuelve a Pendiente.
 */
const actualizar = async (user, id, data) => {
  return withTransaction(async (client) => {
    const turno = await turnoAccesible(client, user, id, { paraModificar: true, bloquear: true });
    if (!ESTADOS_ACTIVOS.includes(turno.estado) || !turno.es_futuro) {
      throw AppError.badRequest('No se puede modificar un turno finalizado o pasado');
    }

    const propio = profesionalPropio(user);
    const nuevo = {
      paciente_id: turno.paciente_id,
      especialidad_id: v.entero(data.especialidad_id) ?? turno.especialidad_id,
      profesional_id: v.entero(data.profesional_id) ?? turno.profesional_id,
      fecha: data.fecha !== undefined ? v.fecha(data.fecha) : turno.fecha,
      hora_inicio: data.hora_inicio !== undefined ? v.hora(data.hora_inicio) : turno.hora_inicio_txt,
      motivo_consulta:
        data.motivo_consulta !== undefined ? v.texto(data.motivo_consulta) : turno.motivo_consulta,
    };
    if (!nuevo.fecha) throw AppError.badRequest('Fecha inválida', { campos: { fecha: 'Fecha inválida' } });
    if (!nuevo.hora_inicio) throw AppError.badRequest('Horario inválido', { campos: { hora_inicio: 'Horario inválido' } });
    if (!nuevo.motivo_consulta) {
      throw AppError.badRequest('Ingresá el motivo de consulta', { campos: { motivo_consulta: 'Ingresá el motivo de consulta' } });
    }
    if (propio && nuevo.profesional_id !== propio) {
      throw AppError.forbidden('No podés pasar el turno a otro profesional');
    }

    const consultorioPedido = esStaff(user) ? v.entero(data.consultorio_id) : null;
    const cambiaHorario =
      nuevo.fecha !== turno.fecha ||
      nuevo.hora_inicio !== turno.hora_inicio_txt ||
      nuevo.profesional_id !== turno.profesional_id ||
      nuevo.especialidad_id !== turno.especialidad_id ||
      (consultorioPedido && consultorioPedido !== turno.consultorio_id);

    if (!cambiaHorario) {
      if (nuevo.motivo_consulta === turno.motivo_consulta) return obtener(user, turno.id);
      await client.query(
        `UPDATE turnos SET motivo_consulta = $1, modificado_por = $2, fecha_modificacion = now() WHERE id = $3`,
        [nuevo.motivo_consulta, user.id, turno.id]
      );
      await registrarHistorial(client, {
        turnoId: turno.id,
        accion: 'modificacion',
        usuarioId: user.id,
        anterior: { motivo_consulta: turno.motivo_consulta },
        nuevo: { motivo_consulta: nuevo.motivo_consulta },
      });
    } else {
      await verificarParticipantes(client, nuevo);
      const horario = await validarHorarioTurno(client, nuevo, {
        excluirTurnoId: turno.id,
        consultorioPreferido: consultorioPedido,
      });
      await client.query(
        `UPDATE turnos
            SET fecha = $1, hora_inicio = $2, hora_fin = $3, profesional_id = $4, especialidad_id = $5,
                consultorio_id = $6, motivo_consulta = $7, estado = 'pendiente',
                modificado_por = $8, fecha_modificacion = now()
          WHERE id = $9`,
        [
          nuevo.fecha,
          horario.hora_inicio,
          horario.hora_fin,
          nuevo.profesional_id,
          nuevo.especialidad_id,
          horario.consultorio_id,
          nuevo.motivo_consulta,
          user.id,
          turno.id,
        ]
      );
      await registrarHistorial(client, {
        turnoId: turno.id,
        accion: 'reprogramacion',
        usuarioId: user.id,
        anterior: {
          fecha: turno.fecha,
          hora_inicio: turno.hora_inicio_txt,
          profesional_id: turno.profesional_id,
          especialidad_id: turno.especialidad_id,
          consultorio_id: turno.consultorio_id,
          estado: turno.estado,
        },
        nuevo: {
          fecha: nuevo.fecha,
          hora_inicio: horario.hora_inicio,
          profesional_id: nuevo.profesional_id,
          especialidad_id: nuevo.especialidad_id,
          consultorio_id: horario.consultorio_id,
          estado: ESTADOS.PENDIENTE,
        },
      });
    }

    const result = await client.query(`${SELECT_TURNO} WHERE t.id = $1`, [turno.id]);
    return result.rows[0];
  });
};

// ---------------------------------------------------------------------------
// Cambios de estado (no revalidan horarios: HU43 criterio 4)
// ---------------------------------------------------------------------------

const cambiarEstado = async (client, user, turno, estadoNuevo, { accion, detalle, extra = {} }) => {
  await client.query(
    `UPDATE turnos SET estado = $1, motivo_cancelacion = $2, cancelado_por = $3,
            modificado_por = $4, fecha_modificacion = now()
      WHERE id = $5`,
    [estadoNuevo, extra.motivo_cancelacion ?? null, extra.cancelado_por ?? null, user.id, turno.id]
  );
  await registrarHistorial(client, {
    turnoId: turno.id,
    accion,
    usuarioId: user.id,
    anterior: { estado: turno.estado },
    nuevo: { estado: estadoNuevo },
    detalle,
  });
  const result = await client.query(`${SELECT_TURNO} WHERE t.id = $1`, [turno.id]);
  return result.rows[0];
};

/** Confirmar (HU42): solo Pendiente y futuro. */
const confirmar = (user, id) =>
  withTransaction(async (client) => {
    const turno = await turnoAccesible(client, user, id, { paraModificar: true, bloquear: true });
    if (turno.estado !== ESTADOS.PENDIENTE || !turno.es_futuro) {
      throw AppError.badRequest('Solo se pueden confirmar turnos pendientes y futuros');
    }
    return cambiarEstado(client, user, turno, ESTADOS.CONFIRMADO, { accion: 'confirmacion' });
  });

/** Cancelar con motivo y solicitante (HU22). El turno no se borra. */
const cancelar = (user, id, data) =>
  withTransaction(async (client) => {
    const motivo = v.texto(data.motivo);
    const solicitante = String(data.solicitado_por || '');
    const errores = new ValidationErrors();
    errores
      .check(motivo, 'motivo', 'Indicá el motivo de la cancelación')
      .check(SOLICITANTES.includes(solicitante), 'solicitado_por', 'Indicá quién pide la cancelación');
    if (motivo && motivo.length > 300) errores.add('motivo', 'El motivo no puede superar los 300 caracteres');
    errores.throwIfAny();

    const turno = await turnoAccesible(client, user, id, { paraModificar: true, bloquear: true });
    if (!ESTADOS_ACTIVOS.includes(turno.estado) || !turno.es_futuro) {
      throw AppError.badRequest('Solo se pueden cancelar turnos pendientes o confirmados que todavía no empezaron');
    }
    return cambiarEstado(client, user, turno, ESTADOS.CANCELADO, {
      accion: 'cancelacion',
      detalle: `${motivo} (solicitado por: ${solicitante})`,
      extra: { motivo_cancelacion: motivo, cancelado_por: solicitante },
    });
  });

/**
 * Registrar asistencia (HU43): Atendido o Ausente desde la hora de inicio.
 * Admin y secretaria pueden corregir Atendido <-> Ausente dentro de 48 horas.
 */
const registrarAsistencia = (user, id, data) =>
  withTransaction(async (client) => {
    const estadoNuevo = data.estado;
    if (![ESTADOS.ATENDIDO, ESTADOS.AUSENTE].includes(estadoNuevo)) {
      throw AppError.badRequest('El estado debe ser Atendido o Ausente');
    }
    const turno = await turnoAccesible(client, user, id, { paraModificar: true, bloquear: true });

    if (ESTADOS_ACTIVOS.includes(turno.estado)) {
      if (turno.es_futuro) {
        throw AppError.badRequest('La asistencia se registra desde la hora de inicio del turno');
      }
      return cambiarEstado(client, user, turno, estadoNuevo, { accion: 'asistencia' });
    }

    if ([ESTADOS.ATENDIDO, ESTADOS.AUSENTE].includes(turno.estado)) {
      if (!esStaff(user)) {
        throw AppError.forbidden('Solo administración o secretaría pueden corregir la asistencia');
      }
      if (!turno.dentro_correccion) {
        throw AppError.badRequest(`La asistencia solo se puede corregir dentro de las ${HORAS_CORRECCION_ASISTENCIA} horas`);
      }
      if (turno.estado === estadoNuevo) throw AppError.badRequest('El turno ya tiene ese estado');
      return cambiarEstado(client, user, turno, estadoNuevo, {
        accion: 'correccion_asistencia',
        detalle: 'Corrección de asistencia',
      });
    }

    throw AppError.badRequest('No se puede registrar asistencia en un turno cancelado');
  });

module.exports = {
  listar,
  obtener,
  crear,
  actualizar,
  confirmar,
  cancelar,
  registrarAsistencia,
  accionesPermitidas,
  HORAS_CORRECCION_ASISTENCIA,
};
