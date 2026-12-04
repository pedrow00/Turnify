const { AppError } = require('../utils/errors');
const { logger } = require('../utils/logger');

// Mensajes para restricciones de la base (unicidad y exclusion). Asi un
// duplicado o un choque de horarios llega al usuario con un texto claro aunque
// lo detecte la base y no la validacion previa (por ejemplo, por concurrencia).
const MENSAJES_RESTRICCION = {
  usuarios_email_unico: 'Ya existe un usuario con ese email',
  usuarios_nombre_usuario_unico: 'Ya existe un usuario con ese nombre de usuario',
  usuarios_cuil_unico: 'Ya existe un usuario con ese CUIL',
  usuarios_profesional_id_key: 'Ese profesional ya tiene un usuario vinculado',
  profesionales_cuil_key: 'Ya existe un profesional con ese CUIL',
  profesionales_email_unico: 'Ya existe un profesional con ese email',
  profesional_especialidades_matricula_unica: 'La matrícula ya está registrada',
  pacientes_dni_key: 'Ya existe un paciente con ese DNI',
  especialidades_nombre_unico: 'La especialidad ya está registrada',
  obras_sociales_nombre_unico: 'La obra social ya está registrada',
  consultorios_numero_unico: 'El consultorio ya existe',
  feriados_fecha_key: 'Esa fecha ya está registrada',
  turnos_sin_superposicion_profesional: 'Ese horario acaba de ocuparse. Elegí otro',
  turnos_sin_superposicion_paciente: 'El paciente ya tiene un turno en ese horario',
  turnos_sin_superposicion_consultorio: 'El consultorio ya está ocupado en ese horario. Elegí otro',
  horarios_sin_superposicion: 'La franja se superpone con otra del mismo día',
};

const traducirErrorBase = (error) => {
  switch (error.code) {
    case '23505': // unique_violation
    case '23P01': // exclusion_violation
      return new AppError(
        MENSAJES_RESTRICCION[error.constraint] || 'Ya existe un registro con esos datos',
        409
      );
    case '23503': // foreign_key_violation
      return new AppError('El registro está relacionado con otros datos y no se puede modificar así', 409);
    case '22P02': // invalid_text_representation
    case '22007': // invalid_datetime_format
    case '22008': // datetime_field_overflow
      return new AppError('Alguno de los datos enviados no tiene un formato válido', 400);
    case '23514': // check_violation
      return new AppError('Alguno de los datos no cumple las reglas del sistema', 400);
    default:
      return null;
  }
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (error, req, res, next) => {
  let appError = error instanceof AppError ? error : traducirErrorBase(error);

  if (!appError && error.type === 'entity.parse.failed') {
    appError = new AppError('El cuerpo de la solicitud no es JSON válido', 400);
  }
  if (!appError && error.type === 'entity.too.large') {
    appError = new AppError('La solicitud es demasiado grande', 413);
  }

  if (appError) {
    return res.status(appError.status).json({ error: appError.message, ...appError.extra });
  }

  // RNF-09: se registra el motivo tecnico, sin cuerpo ni datos personales.
  logger.error('Error no controlado', {
    method: req.method,
    path: req.originalUrl,
    message: error.message,
    code: error.code,
    stack: process.env.NODE_ENV === 'production' ? undefined : error.stack,
  });
  res.status(500).json({ error: 'Ocurrió un error inesperado. Intentá de nuevo.' });
};

const notFoundHandler = (req, res) => {
  res.status(404).json({ error: 'Recurso no encontrado' });
};

module.exports = { errorHandler, notFoundHandler };
