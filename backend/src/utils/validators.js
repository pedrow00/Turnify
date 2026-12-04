/**
 * Validaciones de formato comunes (RN-03). Cada funcion devuelve el valor
 * normalizado o null si no es valido; los servicios deciden el mensaje.
 */

const soloDigitos = (valor) => String(valor ?? '').replace(/\D/g, '');

const texto = (valor) => {
  const limpio = String(valor ?? '').trim().replace(/\s+/g, ' ');
  return limpio || null;
};

const NOMBRE_REGEX = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]+$/;
const nombrePersona = (valor) => {
  const limpio = texto(valor);
  if (!limpio || limpio.length < 2 || limpio.length > 100) return null;
  return NOMBRE_REGEX.test(limpio) ? limpio : null;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const email = (valor) => {
  const limpio = String(valor ?? '').trim().toLowerCase();
  return EMAIL_REGEX.test(limpio) && limpio.length <= 150 ? limpio : null;
};

const dni = (valor) => {
  const digitos = soloDigitos(valor);
  return /^\d{7,8}$/.test(digitos) ? digitos : null;
};

const telefono = (valor) => {
  const digitos = soloDigitos(valor);
  return digitos.length >= 8 && digitos.length <= 15 ? digitos : null;
};

/** Digito verificador de CUIL/CUIT (modulo 11). */
const digitoVerificadorCuil = (diezDigitos) => {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, peso, i) => acc + peso * Number(diezDigitos[i]), 0);
  const resto = 11 - (suma % 11);
  if (resto === 11) return 0;
  if (resto === 10) return null; // combinacion invalida
  return resto;
};

const cuil = (valor) => {
  const digitos = soloDigitos(valor);
  if (!/^\d{11}$/.test(digitos)) return null;
  if (!['20', '23', '24', '27', '30', '33', '34'].includes(digitos.slice(0, 2))) return null;
  const esperado = digitoVerificadorCuil(digitos.slice(0, 10));
  return esperado !== null && esperado === Number(digitos[10]) ? digitos : null;
};

const formatearCuil = (valor) => {
  const d = soloDigitos(valor);
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : String(valor ?? '');
};

const FECHA_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const fecha = (valor) => {
  const limpio = String(valor ?? '').slice(0, 10);
  if (!FECHA_REGEX.test(limpio)) return null;
  const date = new Date(`${limpio}T12:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== limpio ? null : limpio;
};

const HORA_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const hora = (valor) => {
  const limpio = String(valor ?? '').slice(0, 5);
  return HORA_REGEX.test(limpio) ? limpio : null;
};

const entero = (valor) => {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const listaEnteros = (valor) => {
  if (!Array.isArray(valor)) return [];
  return [...new Set(valor.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
};

/** Requisitos de contrasena (HU31 criterio 3). Devuelve el problema o null. */
const problemaPassword = (valor) => {
  const pass = String(valor ?? '');
  if (pass.length < 8) return 'La contraseña debe tener al menos 8 caracteres';
  if (pass.length > 72) return 'La contraseña no puede superar los 72 caracteres';
  if (!/[A-Za-z]/.test(pass)) return 'La contraseña debe incluir al menos una letra';
  if (!/\d/.test(pass)) return 'La contraseña debe incluir al menos un número';
  return null;
};

const NOMBRE_USUARIO_REGEX = /^[a-z0-9._-]{3,30}$/;
const nombreUsuario = (valor) => {
  const limpio = String(valor ?? '').trim().toLowerCase();
  if (!NOMBRE_USUARIO_REGEX.test(limpio) || /^\d+$/.test(limpio)) return null;
  return limpio;
};

const booleano = (valor) => valor === true || valor === 'true';

module.exports = {
  soloDigitos,
  texto,
  nombrePersona,
  email,
  dni,
  telefono,
  cuil,
  digitoVerificadorCuil,
  formatearCuil,
  fecha,
  hora,
  entero,
  listaEnteros,
  problemaPassword,
  nombreUsuario,
  booleano,
};
