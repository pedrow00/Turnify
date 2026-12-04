const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError, ValidationErrors } = require('../utils/errors');
const v = require('../utils/validators');
const { profesionalPropio, ROLES } = require('../middlewares/auth');
const usuarioService = require('./usuario.service');
const { SQL_ACTIVO_FUTURO, SELECT_TURNO_RESUMEN, cancelarTurnos } = require('./turnoComun');

const DURACIONES = [10, 15, 20, 30, 45, 60];

const SELECT_PROFESIONAL = `
  SELECT p.*,
    COALESCE((
      SELECT json_agg(json_build_object('id', e.id, 'nombre', e.nombre, 'matricula', pe.matricula,
                                        'es_principal', pe.es_principal, 'activo', e.activo)
                      ORDER BY pe.es_principal DESC, e.nombre)
        FROM profesional_especialidades pe JOIN especialidades e ON e.id = pe.especialidad_id
       WHERE pe.profesional_id = p.id), '[]') AS especialidades,
    COALESCE((
      SELECT json_agg(json_build_object('id', c.id, 'numero', c.numero, 'piso', c.piso,
                                        'ubicacion', c.ubicacion, 'activo', c.activo) ORDER BY c.numero)
        FROM profesional_consultorios pc JOIN consultorios c ON c.id = pc.consultorio_id
       WHERE pc.profesional_id = p.id), '[]') AS consultorios,
    COALESCE((
      SELECT json_agg(json_build_object('id', h.id, 'dia_semana', h.dia_semana,
                                        'hora_inicio', to_char(h.hora_inicio, 'HH24:MI'),
                                        'hora_fin', to_char(h.hora_fin, 'HH24:MI'),
                                        'consultorio_id', h.consultorio_id, 'consultorio', c.numero)
                      ORDER BY h.dia_semana, h.hora_inicio)
        FROM horarios_profesionales h JOIN consultorios c ON c.id = h.consultorio_id
       WHERE h.profesional_id = p.id), '[]') AS horarios,
    COALESCE((
      SELECT json_agg(json_build_object('id', i.id, 'fecha_desde', i.fecha_desde, 'fecha_hasta', i.fecha_hasta,
                                        'hora_inicio', to_char(i.hora_inicio, 'HH24:MI'),
                                        'hora_fin', to_char(i.hora_fin, 'HH24:MI'), 'motivo', i.motivo)
                      ORDER BY i.fecha_desde)
        FROM indisponibilidades i
       WHERE i.profesional_id = p.id AND i.fecha_hasta >= hoy_ar()), '[]') AS indisponibilidades,
    CASE WHEN u.id IS NULL THEN NULL ELSE
      json_build_object('id', u.id, 'nombre_usuario', u.nombre_usuario, 'email', u.email, 'activo', u.activo)
    END AS usuario
  FROM profesionales p
  LEFT JOIN usuarios u ON u.profesional_id = p.id
`;

const presentar = (p) => {
  if (!p) return p;
  const principal = p.especialidades.find((e) => e.es_principal) ?? p.especialidades[0] ?? null;
  return { ...p, cuil_formateado: v.formatearCuil(p.cuil), especialidad_principal: principal };
};

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

/** Listado (HU2). Un profesional solo ve su propia ficha. */
const listar = async (user, query = {}) => {
  const condiciones = [];
  const params = [];
  const propio = profesionalPropio(user);
  if (propio) {
    params.push(propio);
    condiciones.push(`p.id = $${params.length}`);
  }
  if (query.estado === 'activo' || query.estado === 'inhabilitado') {
    params.push(query.estado === 'activo');
    condiciones.push(`p.activo = $${params.length}`);
  }
  if (v.entero(query.especialidad_id)) {
    params.push(v.entero(query.especialidad_id));
    condiciones.push(
      `EXISTS (SELECT 1 FROM profesional_especialidades x WHERE x.profesional_id = p.id AND x.especialidad_id = $${params.length})`
    );
  }
  const q = String(query.q || '').trim().toLowerCase();
  if (q) {
    params.push(`%${q}%`);
    condiciones.push(
      `(lower(p.nombre || ' ' || p.apellido) LIKE $${params.length} OR lower(p.apellido || ' ' || p.nombre) LIKE $${params.length})`
    );
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const result = await pool.query(
    `${SELECT_PROFESIONAL} ${where} ORDER BY p.activo DESC, lower(p.apellido), lower(p.nombre)`,
    params
  );
  return result.rows.map(presentar);
};

const buscar = async (client, id) => {
  const profesionalId = v.entero(id);
  if (!profesionalId) return null;
  const result = await client.query(`${SELECT_PROFESIONAL} WHERE p.id = $1`, [profesionalId]);
  return presentar(result.rows[0]) ?? null;
};

/** Detalle (HU2 criterio 3). Un profesional que pide otra ficha recibe 404. */
const obtener = async (user, id) => {
  const propio = profesionalPropio(user);
  const profesional = await buscar(pool, id);
  if (!profesional || (propio && profesional.id !== propio)) {
    throw AppError.notFound('El profesional no existe');
  }
  return profesional;
};

// ---------------------------------------------------------------------------
// Validaciones
// ---------------------------------------------------------------------------

const validarFicha = (data, errores) => {
  const ficha = {
    nombre: v.nombrePersona(data.nombre),
    apellido: v.nombrePersona(data.apellido),
    cuil: v.cuil(data.cuil),
    email: v.email(data.email),
    telefono: v.telefono(data.telefono),
    sexo: v.texto(data.sexo),
    calle: v.texto(data.calle),
    numero: v.texto(data.numero),
    codigo_postal: v.texto(data.codigo_postal),
    piso: v.texto(data.piso),
    departamento: v.texto(data.departamento),
    provincia_nombre: v.texto(data.provincia_nombre),
    localidad_nombre: v.texto(data.localidad_nombre),
    foto_url: v.texto(data.foto_url),
    duracion_turno: data.duracion_turno ? Number(data.duracion_turno) : 15,
  };
  errores
    .check(ficha.nombre, 'nombre', 'Ingresá un nombre válido (solo letras)')
    .check(ficha.apellido, 'apellido', 'Ingresá un apellido válido (solo letras)')
    .check(ficha.cuil, 'cuil', 'El CUIL no es válido (11 dígitos con dígito verificador correcto)')
    .check(ficha.email, 'email', 'Ingresá un email válido')
    .check(ficha.telefono, 'telefono', 'El teléfono debe tener entre 8 y 15 dígitos')
    .check(DURACIONES.includes(ficha.duracion_turno), 'duracion_turno', 'Elegí una duración válida');
  if (ficha.foto_url && ficha.foto_url.length > 2_000_000) {
    errores.add('foto_url', 'La foto es demasiado grande (máximo 1,5 MB)');
  }
  return ficha;
};

const validarEspecialidades = (lista, errores) => {
  const especialidades = (Array.isArray(lista) ? lista : [])
    .map((e) => ({
      especialidad_id: v.entero(e.especialidad_id ?? e.id),
      matricula: String(e.matricula ?? '').trim().toUpperCase(),
      es_principal: e.es_principal === true,
    }))
    .filter((e) => e.especialidad_id);

  if (!especialidades.length) {
    errores.add('especialidades', 'Agregá al menos una especialidad con su matrícula');
    return especialidades;
  }
  const ids = new Set();
  for (const e of especialidades) {
    if (ids.has(e.especialidad_id)) errores.add('especialidades', 'No se puede repetir una especialidad');
    ids.add(e.especialidad_id);
    if (!/^[A-Z0-9 .-]{3,50}$/.test(e.matricula)) {
      errores.add('especialidades', 'Cada especialidad necesita una matrícula válida (3 a 50 caracteres)');
    }
  }
  if (especialidades.filter((e) => e.es_principal).length !== 1) {
    errores.add('especialidades', 'Marcá exactamente una especialidad como principal');
  }
  return especialidades;
};

/** Especialidades activas y consultorios activos que admiten alguna de ellas (HU1 criterio 5). */
const verificarCatalogos = async (client, especialidades, consultorioIds) => {
  const espIds = especialidades.map((e) => e.especialidad_id);
  const esp = await client.query('SELECT id, nombre, activo FROM especialidades WHERE id = ANY($1::int[])', [espIds]);
  if (esp.rows.length !== espIds.length) throw AppError.badRequest('Alguna especialidad elegida no existe');
  const inactiva = esp.rows.find((e) => !e.activo);
  if (inactiva) throw AppError.badRequest(`La especialidad ${inactiva.nombre} está desactivada`);

  if (!consultorioIds.length) {
    throw AppError.badRequest('Asigná al menos un consultorio', {
      campos: { consultorio_ids: 'Asigná al menos un consultorio' },
    });
  }
  const cons = await client.query(
    `SELECT c.id, c.numero, c.activo,
            bool_or(ce.especialidad_id = ANY($2::int[])) AS compatible
       FROM consultorios c LEFT JOIN consultorio_especialidades ce ON ce.consultorio_id = c.id
      WHERE c.id = ANY($1::int[]) GROUP BY c.id`,
    [consultorioIds, espIds]
  );
  if (cons.rows.length !== consultorioIds.length) throw AppError.badRequest('Algún consultorio elegido no existe');
  for (const c of cons.rows) {
    if (!c.activo) throw AppError.badRequest(`El consultorio ${c.numero} está dado de baja`);
    if (!c.compatible) {
      throw AppError.badRequest(`El consultorio ${c.numero} no admite las especialidades del profesional`, {
        campos: { consultorio_ids: `El consultorio ${c.numero} no admite las especialidades del profesional` },
      });
    }
  }
};

/** Duplicados de CUIL y matricula con el campo exacto (HU1 criterios 3 y 4). */
const verificarDuplicadosFicha = async (client, ficha, especialidades, excluirId = null) => {
  const dup = await client.query(
    `SELECT
       EXISTS (SELECT 1 FROM profesionales WHERE cuil = $1 AND ($3::int IS NULL OR id <> $3)) AS cuil,
       EXISTS (SELECT 1 FROM profesionales WHERE lower(email) = $2 AND ($3::int IS NULL OR id <> $3)) AS email`,
    [ficha.cuil, ficha.email, excluirId]
  );
  if (dup.rows[0].cuil) {
    throw AppError.conflict('Ya existe un profesional con ese CUIL', { campos: { cuil: 'Ya existe un profesional con ese CUIL' } });
  }
  if (dup.rows[0].email) {
    throw AppError.conflict('Ya existe un profesional con ese email', { campos: { email: 'Ya existe un profesional con ese email' } });
  }
  for (const e of especialidades) {
    const mat = await client.query(
      `SELECT 1 FROM profesional_especialidades
        WHERE especialidad_id = $1 AND upper(matricula) = $2 AND ($3::int IS NULL OR profesional_id <> $3)`,
      [e.especialidad_id, e.matricula, excluirId]
    );
    if (mat.rows.length) {
      throw AppError.conflict(`La matrícula ${e.matricula} ya está registrada`, {
        campos: { especialidades: `La matrícula ${e.matricula} ya está registrada` },
      });
    }
  }
};

const guardarRelaciones = async (client, profesionalId, especialidades, consultorioIds) => {
  await client.query('DELETE FROM profesional_especialidades WHERE profesional_id = $1', [profesionalId]);
  for (const e of especialidades) {
    await client.query(
      `INSERT INTO profesional_especialidades (profesional_id, especialidad_id, matricula, es_principal)
       VALUES ($1, $2, $3, $4)`,
      [profesionalId, e.especialidad_id, e.matricula, e.es_principal]
    );
  }
  await client.query('DELETE FROM profesional_consultorios WHERE profesional_id = $1', [profesionalId]);
  for (const consultorioId of consultorioIds) {
    await client.query('INSERT INTO profesional_consultorios (profesional_id, consultorio_id) VALUES ($1, $2)', [
      profesionalId,
      consultorioId,
    ]);
  }
};

// ---------------------------------------------------------------------------
// Alta (HU1): ficha + usuario en una sola transaccion
// ---------------------------------------------------------------------------

const crear = async (user, data) => {
  const errores = new ValidationErrors();
  const ficha = validarFicha(data, errores);
  const especialidades = validarEspecialidades(data.especialidades, errores);
  const consultorioIds = v.listaEnteros(data.consultorio_ids);
  const nombreUsuario = v.nombreUsuario(data.nombre_usuario);
  errores.check(
    nombreUsuario,
    'nombre_usuario',
    'El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo'
  );
  const problemaPass = v.problemaPassword(data.password);
  if (problemaPass) errores.add('password', problemaPass);
  if (!consultorioIds.length) errores.add('consultorio_ids', 'Asigná al menos un consultorio');
  errores.throwIfAny();

  return withTransaction(async (client) => {
    await verificarCatalogos(client, especialidades, consultorioIds);
    await verificarDuplicadosFicha(client, ficha, especialidades);
    const datosUsuario = {
      nombre: ficha.nombre,
      apellido: ficha.apellido,
      email: ficha.email,
      nombre_usuario: nombreUsuario,
      cuil: ficha.cuil,
    };
    await usuarioService.verificarDuplicados(client, datosUsuario);

    const result = await client.query(
      `INSERT INTO profesionales (nombre, apellido, sexo, cuil, email, telefono, calle, numero, codigo_postal,
                                  piso, departamento, provincia_nombre, localidad_nombre, foto_url,
                                  duracion_turno, modificado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [
        ficha.nombre, ficha.apellido, ficha.sexo, ficha.cuil, ficha.email, ficha.telefono, ficha.calle,
        ficha.numero, ficha.codigo_postal, ficha.piso, ficha.departamento, ficha.provincia_nombre,
        ficha.localidad_nombre, ficha.foto_url, ficha.duracion_turno, user.id,
      ]
    );
    const profesionalId = result.rows[0].id;
    await guardarRelaciones(client, profesionalId, especialidades, consultorioIds);

    const rolId = await usuarioService.obtenerRolId(client, ROLES.PROFESIONAL);
    await client.query(
      `INSERT INTO usuarios (email, password_hash, rol_id, profesional_id, nombre, apellido, nombre_usuario,
                             cuil, debe_cambiar_password, modificado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9)`,
      [
        ficha.email, await usuarioService.hashPassword(data.password), rolId, profesionalId, ficha.nombre,
        ficha.apellido, nombreUsuario, ficha.cuil, user.id,
      ]
    );
    return buscar(client, profesionalId);
  });
};

// ---------------------------------------------------------------------------
// Modificacion (HU3, HU40)
// ---------------------------------------------------------------------------

/** Campos que el profesional puede editar de su propia ficha (HU3 criterio 5). */
const CAMPOS_PROPIOS = [
  'telefono', 'email', 'calle', 'numero', 'codigo_postal', 'piso', 'departamento',
  'provincia_nombre', 'localidad_nombre', 'foto_url', 'duracion_turno',
];

const actualizar = async (user, id, data) => {
  const propio = profesionalPropio(user);
  return withTransaction(async (client) => {
    const actual = await buscar(client, id);
    if (!actual || (propio && actual.id !== propio)) throw AppError.notFound('El profesional no existe');
    if (!actual.activo) {
      throw AppError.badRequest('El profesional está inhabilitado. Reactivalo para poder modificarlo');
    }

    const errores = new ValidationErrors();
    // El profesional solo cambia sus datos de contacto. Admin y secretaria
    // pueden enviar la ficha completa o solo los campos que cambian: lo que no
    // se envia se conserva.
    const base = propio
      ? { ...actual, ...Object.fromEntries(CAMPOS_PROPIOS.filter((c) => c in data).map((c) => [c, data[c]])) }
      : { ...actual, ...data };
    const ficha = validarFicha(base, errores);
    const actualesEsp = actual.especialidades.map((e) => ({ especialidad_id: e.id, matricula: e.matricula, es_principal: e.es_principal }));
    const especialidades =
      propio || data.especialidades === undefined ? actualesEsp : validarEspecialidades(data.especialidades, errores);
    const consultorioIds =
      propio || data.consultorio_ids === undefined ? actual.consultorios.map((c) => c.id) : v.listaEnteros(data.consultorio_ids);
    errores.throwIfAny();

    if (!propio) {
      await verificarCatalogosModificacion(client, actual, especialidades, consultorioIds);
    }
    await verificarDuplicadosFicha(client, ficha, especialidades, actual.id);

    await client.query(
      `UPDATE profesionales SET nombre=$1, apellido=$2, sexo=$3, cuil=$4, email=$5, telefono=$6, calle=$7,
              numero=$8, codigo_postal=$9, piso=$10, departamento=$11, provincia_nombre=$12, localidad_nombre=$13,
              foto_url=$14, duracion_turno=$15, fecha_modificacion=now(), modificado_por=$16
        WHERE id=$17`,
      [
        ficha.nombre, ficha.apellido, ficha.sexo, ficha.cuil, ficha.email, ficha.telefono, ficha.calle,
        ficha.numero, ficha.codigo_postal, ficha.piso, ficha.departamento, ficha.provincia_nombre,
        ficha.localidad_nombre, ficha.foto_url, ficha.duracion_turno, user.id, actual.id,
      ]
    );
    if (!propio) await guardarRelaciones(client, actual.id, especialidades, consultorioIds);

    // La identidad del usuario vinculado acompana a la ficha.
    if (actual.usuario) {
      await usuarioService.verificarDuplicados(
        client,
        { email: ficha.email, nombre_usuario: actual.usuario.nombre_usuario, cuil: ficha.cuil },
        actual.usuario.id
      );
      await client.query(
        `UPDATE usuarios SET nombre=$1, apellido=$2, email=$3, cuil=$4, fecha_modificacion=now(), modificado_por=$5
          WHERE id=$6`,
        [ficha.nombre, ficha.apellido, ficha.email, ficha.cuil, user.id, actual.usuario.id]
      );
    }
    return buscar(client, actual.id);
  });
};

/**
 * Al quitar una especialidad o un consultorio, no puede haber turnos activos
 * futuros que dependan de ellos (HU3 criterio 3) ni franjas en ese consultorio.
 */
const verificarCatalogosModificacion = async (client, actual, especialidades, consultorioIds) => {
  const nuevasEsp = especialidades.map((e) => e.especialidad_id);

  // Las especialidades que se agregan tienen que existir y estar activas.
  const agregadas = nuevasEsp.filter((idEsp) => !actual.especialidades.some((e) => e.id === idEsp));
  if (agregadas.length) {
    const esp = await client.query('SELECT id, nombre, activo FROM especialidades WHERE id = ANY($1::int[])', [agregadas]);
    if (esp.rows.length !== agregadas.length) throw AppError.badRequest('Alguna especialidad elegida no existe');
    const inactiva = esp.rows.find((e) => !e.activo);
    if (inactiva) throw AppError.badRequest(`La especialidad ${inactiva.nombre} está desactivada`);
  }

  if (!consultorioIds.length) {
    throw AppError.badRequest('Asigná al menos un consultorio', { campos: { consultorio_ids: 'Asigná al menos un consultorio' } });
  }
  // Todos los consultorios deben admitir alguna especialidad del profesional;
  // los que se agregan, ademas, tienen que estar activos.
  const cons = await client.query(
    `SELECT c.id, c.numero, c.activo, bool_or(ce.especialidad_id = ANY($2::int[])) AS compatible
       FROM consultorios c LEFT JOIN consultorio_especialidades ce ON ce.consultorio_id = c.id
      WHERE c.id = ANY($1::int[]) GROUP BY c.id`,
    [consultorioIds, nuevasEsp]
  );
  if (cons.rows.length !== consultorioIds.length) throw AppError.badRequest('Algún consultorio elegido no existe');
  for (const c of cons.rows) {
    const agregado = !actual.consultorios.some((x) => x.id === c.id);
    if (agregado && !c.activo) throw AppError.badRequest(`El consultorio ${c.numero} está dado de baja`);
    if (!c.compatible) {
      throw AppError.badRequest(`El consultorio ${c.numero} no admite las especialidades del profesional`, {
        campos: { consultorio_ids: `El consultorio ${c.numero} no admite las especialidades del profesional` },
      });
    }
  }

  const quitadasEsp = actual.especialidades.filter((e) => !nuevasEsp.includes(e.id));
  for (const esp of quitadasEsp) {
    const r = await client.query(
      `SELECT count(*) AS total FROM turnos t
        WHERE t.profesional_id = $1 AND t.especialidad_id = $2 AND ${SQL_ACTIVO_FUTURO}`,
      [actual.id, esp.id]
    );
    if (r.rows[0].total > 0) {
      throw AppError.conflict(
        `Tiene ${r.rows[0].total} turnos futuros con ${esp.nombre}. Reprogramalos o cancelalos antes`
      );
    }
  }

  const quitados = actual.consultorios.filter((c) => !consultorioIds.includes(c.id));
  for (const cons of quitados) {
    const r = await client.query(
      `SELECT count(*) AS total FROM turnos t
        WHERE t.profesional_id = $1 AND t.consultorio_id = $2 AND ${SQL_ACTIVO_FUTURO}`,
      [actual.id, cons.id]
    );
    if (r.rows[0].total > 0) {
      throw AppError.conflict(
        `Tiene ${r.rows[0].total} turnos futuros en el consultorio ${cons.numero}. Reprogramalos o cancelalos antes`
      );
    }
    if (actual.horarios.some((h) => h.consultorio_id === cons.id)) {
      throw AppError.conflict(
        `Tiene franjas horarias en el consultorio ${cons.numero}. Modificalas antes de quitarle el consultorio`
      );
    }
  }
};

// ---------------------------------------------------------------------------
// Inhabilitar y reactivar (HU4, HU36)
// ---------------------------------------------------------------------------

const turnosFuturos = async (client, profesionalId) => {
  const result = await client.query(
    `${SELECT_TURNO_RESUMEN} WHERE t.profesional_id = $1 AND ${SQL_ACTIVO_FUTURO}
     ORDER BY t.fecha, t.hora_inicio`,
    [profesionalId]
  );
  return result.rows;
};

const cambiarEstado = async (user, id, data) => {
  const activo = data.activo;
  if (typeof activo !== 'boolean') throw AppError.badRequest('Estado no válido');

  return withTransaction(async (client) => {
    const actual = await buscar(client, id);
    if (!actual) throw AppError.notFound('El profesional no existe');
    if (actual.activo === activo) {
      throw AppError.badRequest(activo ? 'El profesional ya está activo' : 'El profesional ya está inhabilitado');
    }

    if (!activo) {
      const futuros = await turnosFuturos(client, actual.id);
      if (futuros.length && data.confirmar !== true) {
        throw AppError.conflict(`Tiene ${futuros.length} turnos futuros`, {
          code: 'REQUIERE_CONFIRMACION',
          turnos: futuros,
        });
      }
      await cancelarTurnos(client, futuros.map((f) => f.id), {
        motivo: 'Profesional inhabilitado',
        canceladoPor: 'sistema',
        usuarioId: user.id,
      });
    }

    await client.query(
      `UPDATE profesionales SET activo = $1, fecha_baja = CASE WHEN $1 THEN NULL ELSE now() END,
              fecha_modificacion = now(), modificado_por = $2
        WHERE id = $3`,
      [activo, user.id, actual.id]
    );
    // El usuario vinculado acompana el estado de la ficha.
    await client.query(
      `UPDATE usuarios SET activo = $1, fecha_baja = CASE WHEN $1 THEN NULL ELSE now() END,
              sesion_version = sesion_version + CASE WHEN $1 THEN 0 ELSE 1 END,
              fecha_modificacion = now(), modificado_por = $2
        WHERE profesional_id = $3`,
      [activo, user.id, actual.id]
    );
    return buscar(client, actual.id);
  });
};

/** Profesionales activos que atienden una especialidad (selector de turnos). */
const listarParaTurnos = async (user, query = {}) => {
  const propio = profesionalPropio(user);
  const result = await pool.query(
    `SELECT p.id, p.nombre, p.apellido, p.duracion_turno,
            COALESCE(array_agg(pe.especialidad_id), '{}') AS especialidad_ids
       FROM profesionales p
       JOIN profesional_especialidades pe ON pe.profesional_id = p.id
      WHERE p.activo AND ($1::int IS NULL OR p.id = $1)
        AND ($2::int IS NULL OR EXISTS (SELECT 1 FROM profesional_especialidades x
                                         WHERE x.profesional_id = p.id AND x.especialidad_id = $2))
      GROUP BY p.id
      ORDER BY lower(p.apellido), lower(p.nombre)`,
    [propio, v.entero(query.especialidad_id)]
  );
  return result.rows;
};

module.exports = {
  DURACIONES,
  listar,
  obtener,
  crear,
  actualizar,
  cambiarEstado,
  listarParaTurnos,
};
