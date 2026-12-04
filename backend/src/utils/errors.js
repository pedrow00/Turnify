/**
 * Error de negocio con codigo HTTP. Los servicios lanzan AppError y el
 * manejador global (middlewares/errorHandler.js) lo convierte en respuesta.
 *
 *   throw new AppError('El turno no existe', 404);
 *   throw AppError.conflict('Tiene turnos futuros', { turnos });
 */
class AppError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.extra = extra;
  }

  static badRequest(message, extra) {
    return new AppError(message, 400, extra);
  }

  static forbidden(message = 'No tenés permiso para realizar esta acción', extra) {
    return new AppError(message, 403, extra);
  }

  static notFound(message = 'No encontrado', extra) {
    return new AppError(message, 404, extra);
  }

  static conflict(message, extra) {
    return new AppError(message, 409, extra);
  }
}

/**
 * Acumula errores por campo y los lanza juntos (RN-01: el mensaje dice que
 * campo falla). El frontend muestra cada error junto a su input.
 */
class ValidationErrors {
  constructor() {
    this.campos = {};
  }

  add(campo, mensaje) {
    if (!this.campos[campo]) this.campos[campo] = mensaje;
    return this;
  }

  check(condicion, campo, mensaje) {
    if (!condicion) this.add(campo, mensaje);
    return this;
  }

  get hasErrors() {
    return Object.keys(this.campos).length > 0;
  }

  throwIfAny() {
    if (!this.hasErrors) return;
    const [primero] = Object.values(this.campos);
    throw new AppError(primero, 400, { campos: this.campos });
  }
}

module.exports = { AppError, ValidationErrors };
