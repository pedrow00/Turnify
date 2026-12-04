/**
 * Motor de disponibilidad (HU23, RN-06, RN-07, RN-10).
 *
 * "Generar agenda" no guarda nada: los horarios libres se calculan a partir
 * de las franjas de atencion, la duracion del turno de cada profesional, los
 * feriados, las indisponibilidades y los turnos activos.
 *
 * Todo se resuelve con un "contexto" precargado (pocas consultas) y funciones
 * puras sobre ese contexto. Las mismas reglas validan el alta y la
 * reprogramacion de turnos, asi la agenda y la validacion nunca difieren.
 */
const pool = require('../config/db');
const { AppError } = require('../utils/errors');
const v = require('../utils/validators');
const t = require('../utils/tiempo');
const { profesionalPropio } = require('../middlewares/auth');

const cargarContexto = async (client, { profesionalIds, desde, hasta }) => {
  // Con el pool las consultas van en paralelo; dentro de una transaccion
  // (un solo cliente) tienen que ir una despues de otra.
  const ejecutar = client === pool
    ? (consultas) => Promise.all(consultas.map((c) => c()))
    : async (consultas) => {
        const resultados = [];
        for (const c of consultas) resultados.push(await c());
        return resultados;
      };
  const [profesionales, franjas, asignaciones, turnos, feriados, indisponibilidades] =
    await ejecutar([
      () => client.query(
        `SELECT p.id, p.nombre, p.apellido, p.activo, p.duracion_turno,
                COALESCE(array_agg(pe.especialidad_id) FILTER (WHERE pe.especialidad_id IS NOT NULL), '{}') AS especialidades
           FROM profesionales p
           LEFT JOIN profesional_especialidades pe ON pe.profesional_id = p.id
          WHERE p.id = ANY($1::int[])
          GROUP BY p.id`,
        [profesionalIds]
      ),
      () => client.query(
        `SELECT id, profesional_id, consultorio_id, dia_semana,
                to_char(hora_inicio, 'HH24:MI') AS hora_inicio, to_char(hora_fin, 'HH24:MI') AS hora_fin
           FROM horarios_profesionales WHERE profesional_id = ANY($1::int[])
          ORDER BY dia_semana, hora_inicio`,
        [profesionalIds]
      ),
      // Consultorios asignados y activos, con las especialidades que admiten.
      () => client.query(
        `SELECT pc.profesional_id, c.id AS consultorio_id, c.numero,
                COALESCE(array_agg(ce.especialidad_id) FILTER (WHERE ce.especialidad_id IS NOT NULL), '{}') AS especialidades
           FROM profesional_consultorios pc
           JOIN consultorios c ON c.id = pc.consultorio_id AND c.activo
           LEFT JOIN consultorio_especialidades ce ON ce.consultorio_id = c.id
          WHERE pc.profesional_id = ANY($1::int[])
          GROUP BY pc.profesional_id, c.id
          ORDER BY c.numero`,
        [profesionalIds]
      ),
      // Turnos activos del rango: de los profesionales y de cualquier
      // profesional en sus consultorios (para la ocupacion del consultorio).
      () => client.query(
        `SELECT tu.id, tu.fecha, tu.profesional_id, tu.paciente_id, tu.consultorio_id,
                to_char(tu.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(tu.hora_fin, 'HH24:MI') AS hora_fin
           FROM turnos tu
          WHERE tu.fecha BETWEEN $2 AND $3
            AND tu.estado IN ('pendiente', 'confirmado')
            AND (tu.profesional_id = ANY($1::int[])
                 OR tu.consultorio_id IN (SELECT consultorio_id FROM profesional_consultorios
                                           WHERE profesional_id = ANY($1::int[])))`,
        [profesionalIds, desde, hasta]
      ),
      () => client.query('SELECT fecha, descripcion FROM feriados WHERE fecha BETWEEN $1 AND $2', [desde, hasta]),
      () => client.query(
        `SELECT id, profesional_id, fecha_desde, fecha_hasta, motivo,
                to_char(hora_inicio, 'HH24:MI') AS hora_inicio, to_char(hora_fin, 'HH24:MI') AS hora_fin
           FROM indisponibilidades
          WHERE profesional_id = ANY($1::int[]) AND fecha_desde <= $3 AND fecha_hasta >= $2`,
        [profesionalIds, desde, hasta]
      ),
    ]);

  return {
    profesionales: new Map(profesionales.rows.map((p) => [p.id, p])),
    franjas: franjas.rows,
    asignaciones: asignaciones.rows,
    turnos: turnos.rows,
    feriados: new Map(feriados.rows.map((f) => [f.fecha, f.descripcion])),
    indisponibilidades: indisponibilidades.rows,
  };
};

const indisponibilidadDelDia = (ctx, profesionalId, fecha) =>
  ctx.indisponibilidades.filter(
    (i) => i.profesional_id === profesionalId && i.fecha_desde <= fecha && i.fecha_hasta >= fecha
  );

/**
 * Motivo por el que un dia completo no tiene atencion, o null.
 */
const motivoDiaSinAtencion = (ctx, profesional, fecha) => {
  if (!profesional.activo) return 'El profesional está inhabilitado';
  const ahora = t.ahoraArgentina();
  if (fecha < ahora.fecha) return 'No se pueden dar turnos en el pasado';
  if (ctx.feriados.has(fecha)) return `Feriado: ${ctx.feriados.get(fecha)}`;
  const diaCompleto = indisponibilidadDelDia(ctx, profesional.id, fecha).find((i) => !i.hora_inicio);
  if (diaCompleto) return `Profesional no disponible: ${diaCompleto.motivo}`;
  if (!ctx.franjas.some((f) => f.profesional_id === profesional.id)) {
    return 'El profesional no tiene horarios de atención cargados';
  }
  if (!ctx.franjas.some((f) => f.profesional_id === profesional.id && f.dia_semana === t.diaSemanaIso(fecha))) {
    return `El profesional no atiende los ${t.NOMBRES_DIA[t.diaSemanaIso(fecha)].toLowerCase()}`;
  }
  return null;
};

const turnoSeSuperpone = (turno, fecha, inicio, fin, excluirTurnoId) =>
  turno.fecha === fecha &&
  turno.id !== excluirTurnoId &&
  t.seSuperponen(turno.hora_inicio, turno.hora_fin, inicio, fin);

/**
 * RN-10: primero el consultorio de la franja; si no admite la especialidad o
 * esta ocupado, otro asignado al profesional que la admita y este libre.
 * Si se pide un consultorio puntual (admin/secretaria), se valida ese.
 */
const elegirConsultorio = (ctx, { profesionalId, franja, especialidadId, fecha, inicio, fin, excluirTurnoId, preferido }) => {
  const asignados = ctx.asignaciones.filter((a) => a.profesional_id === profesionalId);
  const libre = (a) =>
    a.especialidades.includes(especialidadId) &&
    !ctx.turnos.some((tu) => tu.consultorio_id === a.consultorio_id && turnoSeSuperpone(tu, fecha, inicio, fin, excluirTurnoId));

  if (preferido) {
    const elegido = asignados.find((a) => a.consultorio_id === preferido);
    return elegido && libre(elegido) ? elegido : null;
  }

  const candidatos = [
    ...asignados.filter((a) => a.consultorio_id === franja?.consultorio_id),
    ...asignados.filter((a) => a.consultorio_id !== franja?.consultorio_id),
  ];
  return candidatos.find(libre) ?? null;
};

/**
 * Bloques del dia para un profesional: [{ hora_inicio, hora_fin, estado, consultorio }]
 * estado: libre | ocupado | no_disponible. Los bloques ya pasados se omiten.
 */
const calcularBloques = (ctx, profesional, fecha, { especialidadId = null, excluirTurnoId = null } = {}) => {
  const motivo = motivoDiaSinAtencion(ctx, profesional, fecha);
  if (motivo) return { motivo, bloques: [] };

  const dia = t.diaSemanaIso(fecha);
  const ahora = t.ahoraArgentina();
  const parciales = indisponibilidadDelDia(ctx, profesional.id, fecha).filter((i) => i.hora_inicio);
  const bloques = [];

  for (const franja of ctx.franjas.filter((f) => f.profesional_id === profesional.id && f.dia_semana === dia)) {
    for (
      let m = t.aMinutos(franja.hora_inicio);
      m + profesional.duracion_turno <= t.aMinutos(franja.hora_fin);
      m += profesional.duracion_turno
    ) {
      const inicio = t.desdeMinutos(m);
      const fin = t.desdeMinutos(m + profesional.duracion_turno);
      if (fecha === ahora.fecha && m <= t.aMinutos(ahora.hora)) continue;

      let estado = 'libre';
      let consultorio = null;
      let detalle = null;

      const parcial = parciales.find((i) => t.seSuperponen(i.hora_inicio, i.hora_fin, inicio, fin));
      if (parcial) {
        estado = 'no_disponible';
        detalle = parcial.motivo;
      } else if (
        ctx.turnos.some(
          (tu) => tu.profesional_id === profesional.id && turnoSeSuperpone(tu, fecha, inicio, fin, excluirTurnoId)
        )
      ) {
        estado = 'ocupado';
      } else if (especialidadId) {
        const elegido = elegirConsultorio(ctx, {
          profesionalId: profesional.id,
          franja,
          especialidadId,
          fecha,
          inicio,
          fin,
          excluirTurnoId,
        });
        if (elegido) {
          consultorio = { id: elegido.consultorio_id, numero: elegido.numero };
        } else {
          estado = 'ocupado';
          detalle = 'Sin consultorio disponible para la especialidad';
        }
      } else {
        const asignado = ctx.asignaciones.find(
          (a) => a.profesional_id === profesional.id && a.consultorio_id === franja.consultorio_id
        );
        consultorio = asignado ? { id: asignado.consultorio_id, numero: asignado.numero } : null;
      }

      bloques.push({ hora_inicio: inicio, hora_fin: fin, estado, consultorio, detalle });
    }
  }

  bloques.sort((a, b) => t.aMinutos(a.hora_inicio) - t.aMinutos(b.hora_inicio));
  const motivoSinBloques =
    bloques.length === 0 ? 'No quedan horarios para esta fecha' : null;
  return { motivo: motivoSinBloques, bloques };
};

/**
 * Valida un horario puntual para alta o reprogramacion (RN-06, RN-07, RN-09,
 * RN-10). Devuelve { hora_fin, consultorio_id } o lanza un AppError con el
 * motivo concreto.
 */
const validarHorario = (ctx, { profesionalId, pacienteId, especialidadId, fecha, horaInicio, excluirTurnoId = null, consultorioPreferido = null }) => {
  const profesional = ctx.profesionales.get(profesionalId);
  if (!profesional) throw AppError.badRequest('El profesional no existe');

  if (t.yaPaso(fecha, horaInicio)) {
    throw AppError.badRequest('No se pueden dar turnos en el pasado', { campos: { hora_inicio: 'Horario pasado' } });
  }
  const motivo = motivoDiaSinAtencion(ctx, profesional, fecha);
  if (motivo) throw AppError.badRequest(motivo, { campos: { fecha: motivo } });

  if (!profesional.especialidades.includes(especialidadId)) {
    throw AppError.badRequest('El profesional no atiende la especialidad elegida', {
      campos: { especialidad_id: 'El profesional no atiende esta especialidad' },
    });
  }

  const inicio = horaInicio;
  const fin = t.desdeMinutos(t.aMinutos(inicio) + profesional.duracion_turno);
  const dia = t.diaSemanaIso(fecha);

  const franja = ctx.franjas.find(
    (f) =>
      f.profesional_id === profesionalId &&
      f.dia_semana === dia &&
      t.aMinutos(f.hora_inicio) <= t.aMinutos(inicio) &&
      t.aMinutos(fin) <= t.aMinutos(f.hora_fin)
  );
  if (!franja) {
    throw AppError.badRequest('El horario elegido está fuera de los horarios de atención del profesional', {
      campos: { hora_inicio: 'Fuera del horario de atención' },
    });
  }

  const parcial = indisponibilidadDelDia(ctx, profesionalId, fecha).find(
    (i) => i.hora_inicio && t.seSuperponen(i.hora_inicio, i.hora_fin, inicio, fin)
  );
  if (parcial) throw AppError.badRequest(`Profesional no disponible en ese horario: ${parcial.motivo}`);

  if (ctx.turnos.some((tu) => tu.profesional_id === profesionalId && turnoSeSuperpone(tu, fecha, inicio, fin, excluirTurnoId))) {
    throw AppError.conflict('Ese horario acaba de ocuparse. Elegí otro');
  }

  const delPaciente = ctx.turnosPaciente?.find((tu) => turnoSeSuperpone(tu, fecha, inicio, fin, excluirTurnoId));
  if (delPaciente) {
    throw AppError.conflict(`El paciente ya tiene un turno en ese horario con ${delPaciente.profesional}`);
  }

  const consultorio = elegirConsultorio(ctx, {
    profesionalId,
    franja,
    especialidadId,
    fecha,
    inicio,
    fin,
    excluirTurnoId,
    preferido: consultorioPreferido,
  });
  if (!consultorio) {
    throw AppError.conflict(
      consultorioPreferido
        ? 'El consultorio elegido no admite la especialidad o está ocupado en ese horario'
        : 'No hay un consultorio libre que admita la especialidad en ese horario'
    );
  }

  return { hora_inicio: inicio, hora_fin: fin, consultorio_id: consultorio.consultorio_id };
};

/** Carga tambien los turnos activos del paciente ese dia (para RN-06). */
const cargarTurnosPaciente = async (client, pacienteId, fecha) => {
  const result = await client.query(
    `SELECT tu.id, tu.fecha, to_char(tu.hora_inicio, 'HH24:MI') AS hora_inicio,
            to_char(tu.hora_fin, 'HH24:MI') AS hora_fin, pr.nombre || ' ' || pr.apellido AS profesional
       FROM turnos tu JOIN profesionales pr ON pr.id = tu.profesional_id
      WHERE tu.paciente_id = $1 AND tu.fecha = $2 AND tu.estado IN ('pendiente', 'confirmado')`,
    [pacienteId, fecha]
  );
  return result.rows;
};

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

/** Disponibilidad de un profesional en una fecha (HU23 criterios 1 a 4). */
const disponibilidadProfesional = async (user, query) => {
  const propio = profesionalPropio(user);
  const profesionalId = propio ?? v.entero(query.profesional_id);
  const fecha = v.fecha(query.fecha);
  if (!profesionalId) throw AppError.badRequest('Elegí un profesional');
  if (!fecha) throw AppError.badRequest('Elegí una fecha válida');

  const ctx = await cargarContexto(pool, { profesionalIds: [profesionalId], desde: fecha, hasta: fecha });
  const profesional = ctx.profesionales.get(profesionalId);
  if (!profesional) throw AppError.notFound('El profesional no existe');

  const resultado = calcularBloques(ctx, profesional, fecha, {
    especialidadId: v.entero(query.especialidad_id),
    excluirTurnoId: v.entero(query.excluir_turno_id),
  });

  return {
    profesional: {
      id: profesional.id,
      nombre: profesional.nombre,
      apellido: profesional.apellido,
      duracion_turno: profesional.duracion_turno,
    },
    fecha,
    ...resultado,
  };
};

/**
 * Proximos horarios libres de todos los profesionales de una especialidad
 * (HU23 criterio 7). Recorre hasta `dias` dias desde `desde`.
 */
const proximosLibres = async (user, query) => {
  const especialidadId = v.entero(query.especialidad_id);
  if (!especialidadId) throw AppError.badRequest('Elegí una especialidad');
  const desde = v.fecha(query.desde) ?? t.ahoraArgentina().fecha;
  const dias = Math.min(Number(query.dias) || 14, 31);
  const limite = Math.min(Number(query.limite) || 30, 100);
  const hasta = t.sumarDias(desde, dias - 1);

  const propio = profesionalPropio(user);
  const profesionales = await pool.query(
    `SELECT p.id FROM profesionales p
       JOIN profesional_especialidades pe ON pe.profesional_id = p.id AND pe.especialidad_id = $1
      WHERE p.activo AND ($2::int IS NULL OR p.id = $2)`,
    [especialidadId, propio]
  );
  const ids = profesionales.rows.map((r) => r.id);
  if (!ids.length) return { especialidad_id: especialidadId, desde, hasta, horarios: [] };

  const ctx = await cargarContexto(pool, { profesionalIds: ids, desde, hasta });
  const horarios = [];
  for (let i = 0; i < dias && horarios.length < limite; i += 1) {
    const fecha = t.sumarDias(desde, i);
    for (const id of ids) {
      const profesional = ctx.profesionales.get(id);
      const { bloques } = calcularBloques(ctx, profesional, fecha, { especialidadId });
      for (const bloque of bloques.filter((b) => b.estado === 'libre')) {
        horarios.push({
          fecha,
          hora_inicio: bloque.hora_inicio,
          hora_fin: bloque.hora_fin,
          consultorio: bloque.consultorio,
          profesional: { id, nombre: profesional.nombre, apellido: profesional.apellido },
        });
      }
    }
  }
  horarios.sort((a, b) => (a.fecha + a.hora_inicio).localeCompare(b.fecha + b.hora_inicio));
  return { especialidad_id: especialidadId, desde, hasta, horarios: horarios.slice(0, limite) };
};

/**
 * Bloques libres y marcas (feriados, indisponibilidad) de varios profesionales
 * en un rango, para pintar la agenda (HU24 criterios 3, 4 y 7).
 */
const agendaRango = async (user, query) => {
  const desde = v.fecha(query.desde);
  const hasta = v.fecha(query.hasta);
  if (!desde || !hasta || hasta < desde) throw AppError.badRequest('Rango de fechas inválido');
  if (t.sumarDias(desde, 42) < hasta) throw AppError.badRequest('El rango no puede superar las 6 semanas');

  const propio = profesionalPropio(user);
  let ids = propio ? [propio] : v.listaEnteros(String(query.profesional_ids || '').split(','));
  if (!propio && !ids.length) {
    const todos = await pool.query('SELECT id FROM profesionales WHERE activo');
    ids = todos.rows.map((r) => r.id);
  }

  const ctx = await cargarContexto(pool, { profesionalIds: ids, desde, hasta });
  const libres = [];
  const bloqueos = [];
  for (let fecha = desde; fecha <= hasta; fecha = t.sumarDias(fecha, 1)) {
    if (ctx.feriados.has(fecha)) {
      bloqueos.push({ tipo: 'feriado', fecha, motivo: `Feriado: ${ctx.feriados.get(fecha)}` });
      continue;
    }
    for (const id of ids) {
      const profesional = ctx.profesionales.get(id);
      if (!profesional) continue;
      for (const ind of indisponibilidadDelDia(ctx, id, fecha)) {
        bloqueos.push({
          tipo: 'indisponibilidad',
          fecha,
          profesional_id: id,
          hora_inicio: ind.hora_inicio,
          hora_fin: ind.hora_fin,
          motivo: `${profesional.nombre} ${profesional.apellido}: ${ind.motivo}`,
        });
      }
      const { bloques } = calcularBloques(ctx, profesional, fecha);
      for (const b of bloques.filter((x) => x.estado === 'libre')) {
        libres.push({ fecha, profesional_id: id, hora_inicio: b.hora_inicio, hora_fin: b.hora_fin });
      }
    }
  }

  const franjas = ctx.franjas.map((f) => ({
    profesional_id: f.profesional_id,
    dia_semana: f.dia_semana,
    hora_inicio: f.hora_inicio,
    hora_fin: f.hora_fin,
  }));
  return { desde, hasta, libres, bloqueos, franjas };
};

module.exports = {
  cargarContexto,
  cargarTurnosPaciente,
  calcularBloques,
  validarHorario,
  disponibilidadProfesional,
  proximosLibres,
  agendaRango,
};
