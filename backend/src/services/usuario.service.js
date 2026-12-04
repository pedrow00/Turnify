const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError, ValidationErrors } = require('../utils/errors');
const v = require('../utils/validators');
const { ROLES } = require('../middlewares/auth');

const BCRYPT_ROUNDS = 10;

const SELECT_USUARIO = `
  SELECT u.id, u.email, u.nombre, u.apellido, u.nombre_usuario, u.cuil,
         u.activo, u.debe_cambiar_password, u.profesional_id,
         u.fecha_creacion, u.fecha_modificacion, u.fecha_baja, u.ultimo_acceso,
         r.nombre AS rol, r.etiqueta AS rol_etiqueta,
         CASE WHEN p.id IS NULL THEN NULL ELSE
           json_build_object('id', p.id, 'nombre', p.nombre, 'apellido', p.apellido, 'activo', p.activo)
         END AS profesional
    FROM usuarios u
    JOIN roles r ON r.id = u.rol_id
    LEFT JOIN profesionales p ON p.id = u.profesional_id
`;

const presentar = (fila) => fila && { ...fila, cuil_formateado: v.formatearCuil(fila.cuil) };

const obtenerRolId = async (client, rol) => {
  const result = await client.query('SELECT id FROM roles WHERE nombre = $1', [rol]);
  if (!result.rows[0]) throw AppError.badRequest('Rol no válido', { campos: { rol: 'Rol no válido' } });
  return result.rows[0].id;
};

const contarAdminsActivos = async (client) => {
  const result = await client.query(
    `SELECT count(*) AS total FROM usuarios u JOIN roles r ON r.id = u.rol_id
      WHERE r.nombre = 'admin' AND u.activo`
  );
  return result.rows[0].total;
};

/** Valida y normaliza los datos de identidad comunes a alta y modificacion. */
const validarIdentidad = (data, errores = new ValidationErrors()) => {
  const datos = {
    nombre: v.nombrePersona(data.nombre),
    apellido: v.nombrePersona(data.apellido),
    email: v.email(data.email),
    nombre_usuario: v.nombreUsuario(data.nombre_usuario),
    cuil: v.cuil(data.cuil),
  };
  errores
    .check(datos.nombre, 'nombre', 'Ingresá un nombre válido (solo letras, entre 2 y 100 caracteres)')
    .check(datos.apellido, 'apellido', 'Ingresá un apellido válido (solo letras, entre 2 y 100 caracteres)')
    .check(datos.email, 'email', 'Ingresá un email válido')
    .check(
      datos.nombre_usuario,
      'nombre_usuario',
      'El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo'
    )
    .check(datos.cuil, 'cuil', 'El CUIL no es válido (11 dígitos con dígito verificador correcto)');
  return datos;
};

/** Verifica duplicados antes de guardar, para devolver el campo exacto (HU26 criterio 2). */
const verificarDuplicados = async (client, datos, excluirId = null) => {
  const result = await client.query(
    `SELECT
       bool_or(lower(email) = $1) AS email,
       bool_or(lower(nombre_usuario) = $2) AS nombre_usuario,
       bool_or(cuil = $3) AS cuil
     FROM usuarios WHERE ($4::int IS NULL OR id <> $4)`,
    [datos.email, datos.nombre_usuario, datos.cuil, excluirId]
  );
  const dup = result.rows[0];
  const errores = new ValidationErrors();
  errores
    .check(!dup.email, 'email', 'Ya existe un usuario con ese email')
    .check(!dup.nombre_usuario, 'nombre_usuario', 'Ya existe un usuario con ese nombre de usuario')
    .check(!dup.cuil, 'cuil', 'Ya existe un usuario con ese CUIL');
  if (errores.hasErrors) {
    const [mensaje] = Object.values(errores.campos);
    throw AppError.conflict(mensaje, { campos: errores.campos });
  }
};

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

// ---------------------------------------------------------------------------
// Autenticacion
// ---------------------------------------------------------------------------

/** Busca por email, nombre de usuario o CUIL (HU29 criterio 1). */
const buscarParaLogin = async (identificador) => {
  const textoIdent = String(identificador ?? '').trim();
  if (!textoIdent) return null;
  const digitos = v.soloDigitos(textoIdent);
  const porCuil = !textoIdent.includes('@') && digitos.length === 11;

  const result = await pool.query(
    `SELECT u.id, u.email, u.password_hash, u.activo, u.sesion_version, r.nombre AS rol
       FROM usuarios u JOIN roles r ON r.id = u.rol_id
      WHERE lower(u.email) = lower($1) OR lower(u.nombre_usuario) = lower($1)
         OR ($2::boolean AND u.cuil = $3)
      LIMIT 1`,
    [textoIdent, porCuil, digitos]
  );
  return result.rows[0] ?? null;
};

// Hash de referencia para comparar aunque el usuario no exista y no revelar,
// por el tiempo de respuesta, que cuentas existen.
const HASH_FALSO = bcrypt.hashSync('turnify-usuario-inexistente', BCRYPT_ROUNDS);

const autenticar = async (identificador, password) => {
  const usuario = await buscarParaLogin(identificador);
  const valido = await bcrypt.compare(String(password ?? ''), usuario?.password_hash ?? HASH_FALSO);

  if (!usuario || !valido) {
    throw new AppError('Usuario o contraseña incorrectos', 401, { code: 'CREDENCIALES_INVALIDAS' });
  }
  // Se informa la baja recien despues de validar la contrasena (HU29 criterio 3).
  if (!usuario.activo) {
    throw new AppError('Tu cuenta está desactivada. Contactá al administrador', 403, {
      code: 'CUENTA_DESACTIVADA',
    });
  }

  await pool.query('UPDATE usuarios SET ultimo_acceso = now() WHERE id = $1', [usuario.id]);
  return { id: usuario.id, sesion_version: usuario.sesion_version };
};

/** Datos de la sesion actual para el frontend (rol, nombre, ficha vinculada). */
const datosSesion = async (id) => {
  const result = await pool.query(`${SELECT_USUARIO} WHERE u.id = $1`, [id]);
  const u = result.rows[0];
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    nombre: u.nombre,
    apellido: u.apellido,
    nombre_completo: `${u.nombre} ${u.apellido}`.trim(),
    nombre_usuario: u.nombre_usuario,
    rol: u.rol,
    rol_etiqueta: u.rol_etiqueta,
    profesional_id: u.profesional_id,
    debe_cambiar_password: u.debe_cambiar_password,
  };
};

/** Perfil propio (HU33): datos de cuenta y, si es profesional, su ficha. */
const perfil = async (id) => {
  const result = await pool.query(`${SELECT_USUARIO} WHERE u.id = $1`, [id]);
  const usuario = presentar(result.rows[0]);
  if (!usuario) throw AppError.notFound('El usuario no existe');

  if (usuario.profesional_id) {
    const ficha = await pool.query(
      `SELECT p.duracion_turno, p.telefono,
         COALESCE((SELECT json_agg(json_build_object('id', e.id, 'nombre', e.nombre,
                     'matricula', pe.matricula, 'es_principal', pe.es_principal)
                     ORDER BY pe.es_principal DESC, e.nombre)
                   FROM profesional_especialidades pe JOIN especialidades e ON e.id = pe.especialidad_id
                  WHERE pe.profesional_id = p.id), '[]') AS especialidades,
         COALESCE((SELECT json_agg(json_build_object('id', c.id, 'numero', c.numero,
                     'piso', c.piso, 'ubicacion', c.ubicacion) ORDER BY c.numero)
                   FROM profesional_consultorios pc JOIN consultorios c ON c.id = pc.consultorio_id
                  WHERE pc.profesional_id = p.id), '[]') AS consultorios
       FROM profesionales p WHERE p.id = $1`,
      [usuario.profesional_id]
    );
    usuario.ficha_profesional = ficha.rows[0] ?? null;
  }
  return usuario;
};

const validarNuevaPassword = (nueva, repetir, campo = 'password_nueva') => {
  const problema = v.problemaPassword(nueva);
  if (problema) throw AppError.badRequest(problema, { campos: { [campo]: problema } });
  if (repetir !== undefined && nueva !== repetir) {
    throw AppError.badRequest('Las contraseñas no coinciden', {
      campos: { password_repetir: 'Las contraseñas no coinciden' },
    });
  }
};

/**
 * Cambio de contrasena propio (HU31). Incrementa sesion_version para cerrar
 * las otras sesiones; devuelve la version nueva para mantener la actual.
 */
const cambiarPasswordPropia = async (id, { password_actual, password_nueva, password_repetir }) => {
  const result = await pool.query('SELECT password_hash FROM usuarios WHERE id = $1', [id]);
  if (!result.rows[0]) throw AppError.notFound('El usuario no existe');

  const valido = await bcrypt.compare(String(password_actual ?? ''), result.rows[0].password_hash);
  if (!valido) {
    throw AppError.badRequest('La contraseña actual no es correcta', {
      campos: { password_actual: 'La contraseña actual no es correcta' },
    });
  }
  validarNuevaPassword(password_nueva, password_repetir);
  if (await bcrypt.compare(password_nueva, result.rows[0].password_hash)) {
    throw AppError.badRequest('La nueva contraseña tiene que ser distinta de la actual', {
      campos: { password_nueva: 'La nueva contraseña tiene que ser distinta de la actual' },
    });
  }

  const update = await pool.query(
    `UPDATE usuarios
        SET password_hash = $1, debe_cambiar_password = false,
            sesion_version = sesion_version + 1, fecha_modificacion = now(), modificado_por = $2
      WHERE id = $2
      RETURNING sesion_version`,
    [await hashPassword(password_nueva), id]
  );
  return update.rows[0].sesion_version;
};

// ---------------------------------------------------------------------------
// Gestion de usuarios (solo administrador)
// ---------------------------------------------------------------------------

const listar = async ({ rol, activo, q } = {}) => {
  const condiciones = [];
  const params = [];
  if (rol) {
    params.push(rol);
    condiciones.push(`r.nombre = $${params.length}`);
  }
  if (activo === 'true' || activo === 'false') {
    params.push(activo === 'true');
    condiciones.push(`u.activo = $${params.length}`);
  }
  if (q && String(q).trim()) {
    params.push(`%${String(q).trim().toLowerCase()}%`);
    const i = params.length;
    condiciones.push(
      `(lower(u.nombre || ' ' || u.apellido) LIKE $${i} OR lower(u.apellido || ' ' || u.nombre) LIKE $${i}
        OR lower(u.nombre_usuario) LIKE $${i} OR lower(u.email) LIKE $${i} OR u.cuil LIKE $${i})`
    );
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const result = await pool.query(
    `${SELECT_USUARIO} ${where} ORDER BY lower(u.apellido), lower(u.nombre)`,
    params
  );
  return result.rows.map(presentar);
};

const obtener = async (id, client = pool) => {
  const result = await client.query(`${SELECT_USUARIO} WHERE u.id = $1`, [id]);
  if (!result.rows[0]) throw AppError.notFound('El usuario no existe');
  return presentar(result.rows[0]);
};

/** Alta de administradores y secretarias (HU26). Los profesionales se crean desde HU1. */
const crear = async (data, actorId) => {
  const errores = new ValidationErrors();
  const datos = validarIdentidad(data, errores);
  errores.check(
    [ROLES.ADMIN, ROLES.SECRETARIA].includes(data.rol),
    'rol',
    'Elegí Administrador o Secretaria. Los profesionales se registran desde Profesionales'
  );
  const problema = v.problemaPassword(data.password);
  if (problema) errores.add('password', problema);
  errores.throwIfAny();

  return withTransaction(async (client) => {
    await verificarDuplicados(client, datos);
    const rolId = await obtenerRolId(client, data.rol);
    const result = await client.query(
      `INSERT INTO usuarios (email, password_hash, rol_id, nombre, apellido, nombre_usuario, cuil,
                             debe_cambiar_password, modificado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8) RETURNING id`,
      [
        datos.email,
        await hashPassword(data.password),
        rolId,
        datos.nombre,
        datos.apellido,
        datos.nombre_usuario,
        datos.cuil,
        actorId,
      ]
    );
    return obtener(result.rows[0].id, client);
  });
};

/** Modificacion de datos (HU28 criterio 1). */
const actualizarDatos = async (id, data, actorId) => {
  const errores = new ValidationErrors();
  const datos = validarIdentidad(data, errores);
  errores.throwIfAny();

  return withTransaction(async (client) => {
    await obtener(id, client);
    await verificarDuplicados(client, datos, Number(id));
    await client.query(
      `UPDATE usuarios SET email = $1, nombre = $2, apellido = $3, nombre_usuario = $4, cuil = $5,
              fecha_modificacion = now(), modificado_por = $6
        WHERE id = $7`,
      [datos.email, datos.nombre, datos.apellido, datos.nombre_usuario, datos.cuil, actorId, id]
    );
    return obtener(id, client);
  });
};

/** Cambio de rol (HU28 criterios 2 a 4, HU32 criterio 8). */
const cambiarRol = async (id, { rol, profesional_id }, actorId) => {
  if (Number(id) === Number(actorId)) {
    throw AppError.badRequest('No podés cambiar tu propio rol');
  }

  return withTransaction(async (client) => {
    const usuario = await obtener(id, client);
    const rolId = await obtenerRolId(client, rol);

    if (usuario.rol === ROLES.ADMIN && rol !== ROLES.ADMIN && usuario.activo) {
      if ((await contarAdminsActivos(client)) <= 1) {
        throw AppError.badRequest('Debe quedar al menos un administrador activo');
      }
    }

    let profesionalId = null;
    if (rol === ROLES.PROFESIONAL) {
      profesionalId = v.entero(profesional_id);
      if (!profesionalId) {
        throw AppError.badRequest('Elegí la ficha de profesional a vincular', {
          campos: { profesional_id: 'Elegí la ficha de profesional a vincular' },
        });
      }
      const ficha = await client.query(
        `SELECT p.id, p.activo, u.id AS usuario_id
           FROM profesionales p LEFT JOIN usuarios u ON u.profesional_id = p.id
          WHERE p.id = $1`,
        [profesionalId]
      );
      const f = ficha.rows[0];
      if (!f) throw AppError.badRequest('La ficha de profesional no existe');
      if (!f.activo) throw AppError.badRequest('La ficha de profesional está inhabilitada');
      if (f.usuario_id && f.usuario_id !== Number(id)) {
        throw AppError.conflict('Esa ficha de profesional ya tiene un usuario vinculado');
      }
    }

    await client.query(
      `UPDATE usuarios SET rol_id = $1, profesional_id = $2, fecha_modificacion = now(), modificado_por = $3
        WHERE id = $4`,
      [rolId, profesionalId, actorId, id]
    );
    return obtener(id, client);
  });
};

/** Contrasena temporal asignada por el admin (HU35): obliga a cambiarla al entrar. */
const asignarPasswordTemporal = async (id, { password }, actorId) => {
  const problema = v.problemaPassword(password);
  if (problema) throw AppError.badRequest(problema, { campos: { password: problema } });

  await obtener(id);
  await pool.query(
    `UPDATE usuarios SET password_hash = $1, debe_cambiar_password = true,
            sesion_version = sesion_version + 1, fecha_modificacion = now(), modificado_por = $2
      WHERE id = $3`,
    [await hashPassword(password), actorId, id]
  );
  return obtener(id);
};

/** Baja logica y reactivacion (HU34). */
const cambiarEstado = async (id, { activo }, actorId) => {
  if (typeof activo !== 'boolean') throw AppError.badRequest('Estado no válido');

  return withTransaction(async (client) => {
    const usuario = await obtener(id, client);
    if (!activo) {
      if (Number(id) === Number(actorId)) {
        throw AppError.badRequest('No podés desactivar tu propio usuario');
      }
      if (usuario.rol === ROLES.ADMIN && usuario.activo && (await contarAdminsActivos(client)) <= 1) {
        throw AppError.badRequest('Debe quedar al menos un administrador activo');
      }
    }
    if (activo && usuario.profesional && !usuario.profesional.activo) {
      throw AppError.badRequest('El profesional vinculado está inhabilitado. Reactivalo desde Profesionales');
    }

    await client.query(
      `UPDATE usuarios
          SET activo = $1,
              fecha_baja = CASE WHEN $1 THEN NULL ELSE now() END,
              sesion_version = sesion_version + CASE WHEN $1 THEN 0 ELSE 1 END,
              fecha_modificacion = now(), modificado_por = $2
        WHERE id = $3`,
      [activo, actorId, id]
    );
    return obtener(id, client);
  });
};

/** Fichas de profesional activas sin usuario, para vincular al cambiar de rol. */
const fichasSinUsuario = async () => {
  const result = await pool.query(
    `SELECT p.id, p.nombre, p.apellido, p.cuil
       FROM profesionales p
      WHERE p.activo AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.profesional_id = p.id)
      ORDER BY lower(p.apellido), lower(p.nombre)`
  );
  return result.rows;
};

const listarRoles = async () => {
  const result = await pool.query('SELECT id, nombre, etiqueta FROM roles ORDER BY id');
  return result.rows;
};

module.exports = {
  BCRYPT_ROUNDS,
  hashPassword,
  validarIdentidad,
  verificarDuplicados,
  obtenerRolId,
  validarNuevaPassword,
  autenticar,
  datosSesion,
  perfil,
  cambiarPasswordPropia,
  listar,
  obtener,
  crear,
  actualizarDatos,
  cambiarRol,
  asignarPasswordTemporal,
  cambiarEstado,
  fichasSinUsuario,
  listarRoles,
};
