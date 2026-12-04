/**
 * Utilidades de horas y fechas. Las horas se manejan como "HH:MM" y las
 * fechas como "YYYY-MM-DD", siempre en hora de Argentina (RN-05).
 */

const ZONA = 'America/Argentina/Buenos_Aires';

const normalizarHora = (valor) => String(valor ?? '').slice(0, 5);

const aMinutos = (valor) => {
  const [h, m] = normalizarHora(valor).split(':').map(Number);
  return h * 60 + m;
};

const desdeMinutos = (minutos) =>
  `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

const seSuperponen = (inicioA, finA, inicioB, finB) =>
  aMinutos(inicioA) < aMinutos(finB) && aMinutos(inicioB) < aMinutos(finA);

/** Fecha y hora actuales en Argentina: { fecha: 'YYYY-MM-DD', hora: 'HH:MM' }. */
const ahoraArgentina = () => {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (tipo) => partes.find((p) => p.type === tipo).value;
  return { fecha: `${get('year')}-${get('month')}-${get('day')}`, hora: `${get('hour')}:${get('minute')}` };
};

/** true si fecha + hora ya paso (o es exactamente ahora). */
const yaPaso = (fecha, horaValor) => {
  const ahora = ahoraArgentina();
  if (fecha < ahora.fecha) return true;
  if (fecha > ahora.fecha) return false;
  return aMinutos(horaValor) <= aMinutos(ahora.hora);
};

/** Dia ISO (1 = lunes ... 7 = domingo) de una fecha YYYY-MM-DD. */
const diaSemanaIso = (fecha) => {
  const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return dia === 0 ? 7 : dia;
};

const sumarDias = (fecha, dias) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

const NOMBRES_DIA = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Convierte una fecha devuelta por pg (Date o string) a YYYY-MM-DD. */
const fechaIso = (valor) => {
  if (!valor) return null;
  if (typeof valor === 'string') return valor.slice(0, 10);
  const y = valor.getFullYear();
  const m = String(valor.getMonth() + 1).padStart(2, '0');
  const d = String(valor.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

module.exports = {
  ZONA,
  normalizarHora,
  aMinutos,
  desdeMinutos,
  seSuperponen,
  ahoraArgentina,
  yaPaso,
  diaSemanaIso,
  sumarDias,
  NOMBRES_DIA,
  fechaIso,
};
