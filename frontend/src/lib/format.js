/** Formatos de fechas, horas y documentos (siempre hora de Argentina). */

const ZONA = 'America/Argentina/Buenos_Aires';

const aDate = (fecha) => new Date(`${String(fecha).slice(0, 10)}T12:00:00`);

/** Fecha de hoy en Argentina como YYYY-MM-DD. */
export const hoyIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date());

export const ahoraHora = () =>
  new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

export const sumarDias = (fecha, dias) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

export const inicioSemana = (fecha) => {
  const dia = aDate(fecha).getDay() || 7;
  return sumarDias(fecha, 1 - dia);
};

export const fechaCorta = (fecha) =>
  fecha ? aDate(fecha).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const mayusculaInicial = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

export const fechaLarga = (fecha) =>
  fecha
    ? mayusculaInicial(aDate(fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
    : '—';

export const fechaMedia = (fecha) =>
  fecha ? mayusculaInicial(aDate(fecha).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })) : '—';

export const diaSemanaCorto = (fecha) => aDate(fecha).toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
export const diaMes = (fecha) => aDate(fecha).getDate();
export const mesCorto = (fecha) => aDate(fecha).toLocaleDateString('es-AR', { month: 'short' }).replace('.', '');

/** Fecha y hora de un timestamp (ISO con zona). */
export const fechaHora = (valor) =>
  valor
    ? new Date(valor).toLocaleString('es-AR', {
        timeZone: ZONA,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export const hora = (valor) => String(valor ?? '').slice(0, 5);

export const relativoDias = (fecha) => {
  const hoy = hoyIso();
  if (fecha === hoy) return 'Hoy';
  if (fecha === sumarDias(hoy, 1)) return 'Mañana';
  if (fecha === sumarDias(hoy, -1)) return 'Ayer';
  return fechaMedia(fecha);
};

export const soloDigitos = (valor) => String(valor ?? '').replace(/\D/g, '');

export const formatearCuil = (valor) => {
  const d = soloDigitos(valor);
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : String(valor ?? '');
};

export const formatearDni = (valor) => {
  const d = soloDigitos(valor);
  return d ? Number(d).toLocaleString('es-AR') : '';
};

export const nombreCompleto = (persona) =>
  persona ? `${persona.nombre ?? ''} ${persona.apellido ?? ''}`.trim() : '';

export const apellidoNombre = (persona) =>
  persona ? `${persona.apellido ?? ''}, ${persona.nombre ?? ''}`.replace(/^, |, $/g, '') : '';

export const DIAS_SEMANA = [
  { valor: 1, nombre: 'Lunes', corto: 'Lun' },
  { valor: 2, nombre: 'Martes', corto: 'Mar' },
  { valor: 3, nombre: 'Miércoles', corto: 'Mié' },
  { valor: 4, nombre: 'Jueves', corto: 'Jue' },
  { valor: 5, nombre: 'Viernes', corto: 'Vie' },
  { valor: 6, nombre: 'Sábado', corto: 'Sáb' },
];

export const nombreDia = (valor) => DIAS_SEMANA.find((d) => d.valor === Number(valor))?.nombre ?? '';

/** Valida CUIL con digito verificador (mismo algoritmo que el backend). */
export const cuilValido = (valor) => {
  const d = soloDigitos(valor);
  if (!/^\d{11}$/.test(d)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(d[i]), 0);
  let dv = 11 - (suma % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) return false;
  return dv === Number(d[10]);
};

export const problemaPassword = (valor) => {
  const pass = String(valor ?? '');
  if (pass.length < 8) return 'Al menos 8 caracteres';
  if (!/[A-Za-z]/.test(pass)) return 'Incluí al menos una letra';
  if (!/\d/.test(pass)) return 'Incluí al menos un número';
  return null;
};

const COLORES_AVATAR = ['#2557e1', '#079455', '#6941c6', '#dc6803', '#0e9384', '#c11574', '#1d45c2', '#b54708'];
export const colorAvatar = (texto) => {
  const s = String(texto ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return COLORES_AVATAR[h % COLORES_AVATAR.length];
};

export const iniciales = (texto) =>
  String(texto ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || '?';

/** Descarga filas como CSV (separador ; para que Excel en español lo abra bien). */
export const descargarCsv = (nombreArchivo, columnas, filas) => {
  const escapar = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lineas = [columnas.map((c) => escapar(c.titulo)).join(';')];
  for (const fila of filas) lineas.push(columnas.map((c) => escapar(c.valor(fila))).join(';'));
  // El BOM inicial hace que Excel detecte UTF-8 (tildes y ñ).
  const blob = new Blob(['﻿', lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  a.click();
  URL.revokeObjectURL(url);
};
