const pool = require('../config/db');
const { AppError } = require('../utils/errors');
const v = require('../utils/validators');
const t = require('../utils/tiempo');
const { profesionalPropio } = require('../middlewares/auth');
const { SELECT_TURNO } = require('./turnoComun');

/**
 * Resumen para la pantalla de inicio. Todo queda filtrado por el profesional
 * cuando quien consulta es un profesional.
 */
const resumen = async (user) => {
  const propio = profesionalPropio(user);
  const hoy = t.ahoraArgentina().fecha;
  const manana = t.sumarDias(hoy, 1);
  const inicioSemana = t.sumarDias(hoy, 1 - t.diaSemanaIso(hoy));
  const finSemana = t.sumarDias(inicioSemana, 6);
  const filtroProf = propio ? 'AND t.profesional_id = $2' : '';
  const params = (fecha) => (propio ? [fecha, propio] : [fecha]);

  const [hoyEstados, mananaPendientes, semana, proximos, totales, porDia] = await Promise.all([
    pool.query(
      `SELECT t.estado, count(*) AS total FROM turnos t WHERE t.fecha = $1 ${filtroProf} GROUP BY t.estado`,
      params(hoy)
    ),
    pool.query(
      `SELECT count(*) AS total FROM turnos t WHERE t.fecha = $1 AND t.estado = 'pendiente' ${filtroProf}`,
      params(manana)
    ),
    pool.query(
      `SELECT count(*) FILTER (WHERE t.estado = 'atendido') AS atendidos,
              count(*) FILTER (WHERE t.estado = 'ausente') AS ausentes,
              count(*) FILTER (WHERE t.estado = 'cancelado') AS cancelados,
              count(*) FILTER (WHERE t.estado IN ('pendiente', 'confirmado')) AS activos
         FROM turnos t WHERE t.fecha BETWEEN $1 AND $${propio ? 3 : 2} ${propio ? 'AND t.profesional_id = $2' : ''}`,
      propio ? [inicioSemana, propio, finSemana] : [inicioSemana, finSemana]
    ),
    pool.query(
      `${SELECT_TURNO}
        WHERE t.estado IN ('pendiente', 'confirmado') AND (t.fecha + t.hora_fin) > ahora_ar()
          AND t.fecha <= $1::date + 7 ${filtroProf}
        ORDER BY t.fecha, t.hora_inicio LIMIT 8`,
      params(hoy)
    ),
    pool.query(
      `SELECT (SELECT count(*) FROM pacientes WHERE activo) AS pacientes,
              (SELECT count(*) FROM profesionales WHERE activo) AS profesionales,
              (SELECT count(*) FROM consultorios WHERE activo) AS consultorios,
              (SELECT count(*) FROM especialidades WHERE activo) AS especialidades`
    ),
    pool.query(
      `SELECT d::date AS fecha,
              count(t.id) FILTER (WHERE t.estado <> 'cancelado') AS turnos
         FROM generate_series($1::date, $1::date + 6, interval '1 day') d
         LEFT JOIN turnos t ON t.fecha = d::date ${propio ? 'AND t.profesional_id = $2' : ''}
        GROUP BY d ORDER BY d`,
      propio ? [inicioSemana, propio] : [inicioSemana]
    ),
  ]);

  const estadosHoy = Object.fromEntries(hoyEstados.rows.map((r) => [r.estado, r.total]));
  return {
    fecha: hoy,
    hoy: {
      total: hoyEstados.rows.filter((r) => r.estado !== 'cancelado').reduce((a, r) => a + r.total, 0),
      pendientes: estadosHoy.pendiente ?? 0,
      confirmados: estadosHoy.confirmado ?? 0,
      atendidos: estadosHoy.atendido ?? 0,
      ausentes: estadosHoy.ausente ?? 0,
      cancelados: estadosHoy.cancelado ?? 0,
    },
    manana_pendientes: mananaPendientes.rows[0].total,
    semana: { desde: inicioSemana, hasta: finSemana, ...semana.rows[0], por_dia: porDia.rows },
    proximos: proximos.rows,
    totales: propio ? null : totales.rows[0],
  };
};

/**
 * Reportes de ocupacion y ausentismo (HU48): por profesional y por
 * especialidad en un rango. La capacidad se calcula con las franjas de
 * atencion, sin contar feriados ni dias de indisponibilidad completa.
 */
const reportes = async (query) => {
  const hoy = t.ahoraArgentina().fecha;
  const desde = v.fecha(query.desde) ?? t.sumarDias(hoy, -30);
  const hasta = v.fecha(query.hasta) ?? hoy;
  if (hasta < desde) throw AppError.badRequest('La fecha hasta debe ser posterior a la fecha desde');
  if (t.sumarDias(desde, 366) < hasta) throw AppError.badRequest('El rango no puede superar un año');

  const [porProfesional, porEspecialidad, franjas, feriados, indisp] = await Promise.all([
    pool.query(
      `SELECT p.id, p.nombre || ' ' || p.apellido AS nombre, p.duracion_turno, p.activo,
              count(t.id) AS total,
              count(t.id) FILTER (WHERE t.estado = 'atendido') AS atendidos,
              count(t.id) FILTER (WHERE t.estado = 'ausente') AS ausentes,
              count(t.id) FILTER (WHERE t.estado = 'cancelado') AS cancelados,
              count(t.id) FILTER (WHERE t.estado IN ('pendiente', 'confirmado')) AS activos,
              COALESCE(sum(EXTRACT(EPOCH FROM (t.hora_fin - t.hora_inicio)) / 60)
                       FILTER (WHERE t.estado <> 'cancelado'), 0) AS minutos_ocupados
         FROM profesionales p
         LEFT JOIN turnos t ON t.profesional_id = p.id AND t.fecha BETWEEN $1 AND $2
        GROUP BY p.id ORDER BY lower(p.apellido)`,
      [desde, hasta]
    ),
    pool.query(
      `SELECT e.id, e.nombre,
              count(t.id) AS total,
              count(t.id) FILTER (WHERE t.estado = 'atendido') AS atendidos,
              count(t.id) FILTER (WHERE t.estado = 'ausente') AS ausentes,
              count(t.id) FILTER (WHERE t.estado = 'cancelado') AS cancelados,
              count(t.id) FILTER (WHERE t.estado IN ('pendiente', 'confirmado')) AS activos
         FROM especialidades e
         LEFT JOIN turnos t ON t.especialidad_id = e.id AND t.fecha BETWEEN $1 AND $2
        GROUP BY e.id HAVING count(t.id) > 0 OR e.activo ORDER BY e.nombre`,
      [desde, hasta]
    ),
    pool.query(
      `SELECT profesional_id, dia_semana,
              sum(EXTRACT(EPOCH FROM (hora_fin - hora_inicio)) / 60) AS minutos
         FROM horarios_profesionales GROUP BY profesional_id, dia_semana`
    ),
    pool.query('SELECT fecha FROM feriados WHERE fecha BETWEEN $1 AND $2', [desde, hasta]),
    pool.query(
      `SELECT profesional_id, fecha_desde, fecha_hasta FROM indisponibilidades
        WHERE hora_inicio IS NULL AND fecha_desde <= $2 AND fecha_hasta >= $1`,
      [desde, hasta]
    ),
  ]);

  const esFeriado = new Set(feriados.rows.map((f) => f.fecha));
  const capacidad = new Map();
  for (let fecha = desde; fecha <= hasta; fecha = t.sumarDias(fecha, 1)) {
    if (esFeriado.has(fecha)) continue;
    const dia = t.diaSemanaIso(fecha);
    for (const f of franjas.rows.filter((x) => x.dia_semana === dia)) {
      const bloqueado = indisp.rows.some(
        (i) => i.profesional_id === f.profesional_id && i.fecha_desde <= fecha && i.fecha_hasta >= fecha
      );
      if (!bloqueado) capacidad.set(f.profesional_id, (capacidad.get(f.profesional_id) ?? 0) + f.minutos);
    }
  }

  const tasa = (parte, total) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0);
  const profesionales = porProfesional.rows.map((p) => {
    const minutosDisponibles = capacidad.get(p.id) ?? 0;
    const finalizados = p.atendidos + p.ausentes;
    return {
      ...p,
      minutos_disponibles: minutosDisponibles,
      ocupacion: tasa(p.minutos_ocupados, minutosDisponibles),
      ausentismo: tasa(p.ausentes, finalizados),
    };
  });
  const especialidades = porEspecialidad.rows.map((e) => ({
    ...e,
    ausentismo: tasa(e.ausentes, e.atendidos + e.ausentes),
  }));
  const totales = profesionales.reduce(
    (acc, p) => ({
      total: acc.total + p.total,
      atendidos: acc.atendidos + p.atendidos,
      ausentes: acc.ausentes + p.ausentes,
      cancelados: acc.cancelados + p.cancelados,
      minutos_ocupados: acc.minutos_ocupados + p.minutos_ocupados,
      minutos_disponibles: acc.minutos_disponibles + p.minutos_disponibles,
    }),
    { total: 0, atendidos: 0, ausentes: 0, cancelados: 0, minutos_ocupados: 0, minutos_disponibles: 0 }
  );

  return {
    desde,
    hasta,
    totales: {
      ...totales,
      ocupacion: tasa(totales.minutos_ocupados, totales.minutos_disponibles),
      ausentismo: tasa(totales.ausentes, totales.atendidos + totales.ausentes),
    },
    profesionales,
    especialidades,
  };
};

module.exports = { resumen, reportes };
