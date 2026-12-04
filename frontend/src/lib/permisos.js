/**
 * Matriz de permisos del frontend. Es un espejo de la del backend: solo
 * decide que se muestra; la API valida igual cada accion (HU32 criterio 3).
 */
export const ROLES = Object.freeze({
  ADMIN: 'admin',
  SECRETARIA: 'secretaria',
  PROFESIONAL: 'profesional',
});

const { ADMIN, SECRETARIA, PROFESIONAL } = ROLES;
const TODOS = [ADMIN, SECRETARIA, PROFESIONAL];
const STAFF = [ADMIN, SECRETARIA];

export const PERMISOS = {
  'usuarios.gestionar': [ADMIN],
  'profesionales.ver': TODOS,
  'profesionales.listar': STAFF,
  'profesionales.crear': [ADMIN],
  'profesionales.editar': STAFF,
  'profesionales.estado': [ADMIN],
  'especialidades.ver': STAFF,
  'especialidades.gestionar': [ADMIN],
  'consultorios.ver': TODOS,
  'consultorios.gestionar': [ADMIN],
  'obras.gestionar': [ADMIN],
  'feriados.gestionar': [ADMIN],
  'pacientes.ver': TODOS,
  'pacientes.crear': TODOS,
  'pacientes.editar': STAFF,
  'pacientes.estado': [ADMIN],
  'pacientes.corregirDni': [ADMIN],
  'horarios.gestionar': TODOS,
  'horarios.elegirProfesional': STAFF,
  'turnos.ver': TODOS,
  'turnos.crear': TODOS,
  'turnos.filtrarProfesional': STAFF,
  'turnos.elegirConsultorio': STAFF,
  'turnos.corregirAsistencia': STAFF,
  'reportes.ver': [ADMIN],
};

export const puede = (user, permiso) => Boolean(user && PERMISOS[permiso]?.includes(user.rol));
export const esProfesional = (user) => user?.rol === PROFESIONAL;
export const esAdmin = (user) => user?.rol === ADMIN;
