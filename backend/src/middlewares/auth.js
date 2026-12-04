const pool = require('../config/db');
const { AppError } = require('../utils/errors');

const ROLES = Object.freeze({
  ADMIN: 'admin',
  SECRETARIA: 'secretaria',
  PROFESIONAL: 'profesional',
});

const destruirSesion = (req) =>
  new Promise((resolve) => {
    if (!req.session) return resolve();
    req.session.destroy(() => resolve());
  });

const cargarUsuario = async (id) => {
  const result = await pool.query(
    `SELECT u.id, u.email, u.nombre, u.apellido, u.activo, u.sesion_version,
            u.debe_cambiar_password, u.profesional_id, r.nombre AS rol,
            p.activo AS profesional_activo
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN profesionales p ON p.id = u.profesional_id
      WHERE u.id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
};

/**
 * Valida la sesion contra la base en cada request (HU32 criterio 7):
 * - usuario inexistente o desactivado -> se cierra la sesion;
 * - contrasena cambiada en otro lado (sesion_version distinta) -> se cierra;
 * - cambio de rol -> se aplica en el acto, porque req.user sale de la base.
 *
 * Con { permitirCambioPendiente: true } deja pasar a quien todavia tiene que
 * cambiar la contrasena temporal (HU35); el resto de la API le responde 403.
 */
const autenticar = ({ permitirCambioPendiente = false } = {}) => async (req, res, next) => {
  const sesion = req.session?.user;
  if (!sesion) {
    return next(new AppError('Tenés que iniciar sesión', 401, { code: 'NO_AUTENTICADO' }));
  }

  const usuario = await cargarUsuario(sesion.id);

  if (!usuario || usuario.sesion_version !== sesion.sesion_version) {
    await destruirSesion(req);
    return next(new AppError('Tu sesión expiró. Iniciá sesión de nuevo.', 401, { code: 'SESION_EXPIRADA' }));
  }

  if (!usuario.activo) {
    await destruirSesion(req);
    return next(
      new AppError('Tu cuenta está desactivada. Contactá al administrador', 401, { code: 'CUENTA_DESACTIVADA' })
    );
  }

  if (usuario.debe_cambiar_password && !permitirCambioPendiente) {
    return next(
      new AppError('Tenés que cambiar tu contraseña temporal antes de continuar', 403, {
        code: 'DEBE_CAMBIAR_PASSWORD',
      })
    );
  }

  req.user = {
    id: usuario.id,
    email: usuario.email,
    nombre: usuario.nombre,
    apellido: usuario.apellido,
    rol: usuario.rol,
    profesional_id: usuario.profesional_id,
    debe_cambiar_password: usuario.debe_cambiar_password,
  };
  next();
};

const requireAuth = autenticar();
const requireAuthPermitiendoCambioPassword = autenticar({ permitirCambioPendiente: true });

/** Restringe la ruta a los roles indicados (403 si no corresponde). */
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return next(new AppError('Tenés que iniciar sesión', 401));
  if (!roles.includes(req.user.rol)) {
    return next(AppError.forbidden('No tenés permiso para realizar esta acción'));
  }
  next();
};

const esProfesional = (user) => user?.rol === ROLES.PROFESIONAL;
const esAdmin = (user) => user?.rol === ROLES.ADMIN;
const esStaff = (user) => user?.rol === ROLES.ADMIN || user?.rol === ROLES.SECRETARIA;

/**
 * Para un profesional devuelve el id de su ficha vinculada; para el resto,
 * null (sin restriccion). "Solo los propios" se resuelve siempre en el
 * backend con este valor, nunca con un filtro enviado por el frontend.
 */
const profesionalPropio = (user) => {
  if (!esProfesional(user)) return null;
  if (!user.profesional_id) {
    throw AppError.forbidden('Tu usuario no tiene una ficha de profesional vinculada');
  }
  return user.profesional_id;
};

module.exports = {
  ROLES,
  requireAuth,
  requireAuthPermitiendoCambioPassword,
  requireRole,
  esProfesional,
  esAdmin,
  esStaff,
  profesionalPropio,
};
