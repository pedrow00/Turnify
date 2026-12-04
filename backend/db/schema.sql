-- =============================================================================
-- Turnify: estructura de la base de datos (PostgreSQL 14+)
--
-- Escrito a mano. Se aplica con `npm run db:setup` / `npm run db:reset`.
--
-- Convenciones:
--   * Nada de negocio se borra fisicamente (RN-02): las tablas principales
--     tienen `activo` + `fecha_baja`. Las unicas filas que se eliminan son
--     franjas horarias, indisponibilidades y feriados futuros.
--   * Auditoria (RN-04): fecha_creacion, fecha_modificacion y modificado_por.
--   * Fechas y horas de negocio en hora de Argentina (RN-05): ver ahora_ar().
--   * La concurrencia de turnos (RNF-04) la garantiza la base con
--     restricciones de exclusion, no solo el codigo.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Hora actual de Argentina como timestamp sin zona. Se usa en lugar de now()
-- para comparar con fecha + hora de los turnos, que se guardan en hora local.
CREATE OR REPLACE FUNCTION ahora_ar() RETURNS timestamp
LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::timestamp(0)
$$;

CREATE OR REPLACE FUNCTION hoy_ar() RETURNS date
LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
$$;

-- Normaliza nombres para detectar duplicados sin distinguir mayusculas,
-- tildes ni espacios sobrantes ("Cardiologia" = " cardiología ").
CREATE OR REPLACE FUNCTION normalizar_texto(texto text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(
           lower(translate(trim(texto),
             'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')),
           '\s+', ' ', 'g')
$$;

-- -----------------------------------------------------------------------------
-- Seguridad: roles, usuarios, recuperacion de contrasena
-- -----------------------------------------------------------------------------

CREATE TABLE roles (
  id      integer PRIMARY KEY,
  nombre  varchar(30) NOT NULL UNIQUE,
  etiqueta varchar(50) NOT NULL
);

-- -----------------------------------------------------------------------------
-- Catalogos
-- -----------------------------------------------------------------------------

CREATE TABLE especialidades (
  id                 serial PRIMARY KEY,
  nombre             varchar(100) NOT NULL,
  descripcion        varchar(255),
  activo             boolean NOT NULL DEFAULT true,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion timestamptz,
  fecha_baja         timestamptz
);
CREATE UNIQUE INDEX especialidades_nombre_unico ON especialidades (normalizar_texto(nombre));

CREATE TABLE obras_sociales (
  id                 serial PRIMARY KEY,
  nombre             varchar(100) NOT NULL,
  activo             boolean NOT NULL DEFAULT true,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion timestamptz
);
CREATE UNIQUE INDEX obras_sociales_nombre_unico ON obras_sociales (normalizar_texto(nombre));

CREATE TABLE feriados (
  id             serial PRIMARY KEY,
  fecha          date NOT NULL UNIQUE,
  descripcion    varchar(150) NOT NULL,
  fecha_creacion timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Consultorios
-- -----------------------------------------------------------------------------

CREATE TABLE consultorios (
  id                 serial PRIMARY KEY,
  numero             varchar(20) NOT NULL,
  piso               varchar(10) NOT NULL,
  ubicacion          varchar(150) NOT NULL,
  activo             boolean NOT NULL DEFAULT true,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion timestamptz,
  fecha_baja         timestamptz
);
CREATE UNIQUE INDEX consultorios_numero_unico ON consultorios (lower(numero));

CREATE TABLE consultorio_especialidades (
  consultorio_id  integer NOT NULL REFERENCES consultorios(id),
  especialidad_id integer NOT NULL REFERENCES especialidades(id),
  PRIMARY KEY (consultorio_id, especialidad_id)
);

-- -----------------------------------------------------------------------------
-- Profesionales
-- -----------------------------------------------------------------------------

CREATE TABLE profesionales (
  id                 serial PRIMARY KEY,
  nombre             varchar(100) NOT NULL,
  apellido           varchar(100) NOT NULL,
  sexo               varchar(20),
  cuil               char(11) NOT NULL UNIQUE,
  email              varchar(150) NOT NULL,
  telefono           varchar(20) NOT NULL,
  calle              varchar(150),
  numero             varchar(20),
  codigo_postal      varchar(10),
  piso               varchar(10),
  departamento       varchar(10),
  provincia_nombre   varchar(100),
  localidad_nombre   varchar(100),
  foto_url           text,
  duracion_turno     smallint NOT NULL DEFAULT 15
                     CHECK (duracion_turno IN (10, 15, 20, 30, 45, 60)),
  activo             boolean NOT NULL DEFAULT true,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion timestamptz,
  fecha_baja         timestamptz,
  modificado_por     integer
);
CREATE UNIQUE INDEX profesionales_email_unico ON profesionales (lower(email));

CREATE TABLE profesional_especialidades (
  profesional_id  integer NOT NULL REFERENCES profesionales(id),
  especialidad_id integer NOT NULL REFERENCES especialidades(id),
  matricula       varchar(50) NOT NULL,
  es_principal    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (profesional_id, especialidad_id)
);
-- Una matricula no se repite dentro de la misma especialidad (HU1 criterio 4).
CREATE UNIQUE INDEX profesional_especialidades_matricula_unica
  ON profesional_especialidades (especialidad_id, upper(matricula));
-- Exactamente una especialidad principal por profesional.
CREATE UNIQUE INDEX profesional_especialidades_una_principal
  ON profesional_especialidades (profesional_id) WHERE es_principal;

CREATE TABLE profesional_consultorios (
  profesional_id integer NOT NULL REFERENCES profesionales(id),
  consultorio_id integer NOT NULL REFERENCES consultorios(id),
  PRIMARY KEY (profesional_id, consultorio_id)
);

-- Franjas semanales de atencion. dia_semana: 1 = lunes ... 6 = sabado (ISO).
CREATE TABLE horarios_profesionales (
  id                 serial PRIMARY KEY,
  profesional_id     integer NOT NULL REFERENCES profesionales(id),
  consultorio_id     integer NOT NULL REFERENCES consultorios(id),
  dia_semana         smallint NOT NULL CHECK (dia_semana BETWEEN 1 AND 6),
  hora_inicio        time NOT NULL,
  hora_fin           time NOT NULL,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion timestamptz,
  CHECK (hora_fin > hora_inicio),
  -- Un profesional no puede tener dos franjas superpuestas el mismo dia.
  CONSTRAINT horarios_sin_superposicion EXCLUDE USING gist (
    profesional_id WITH =,
    dia_semana WITH =,
    tsrange('2000-01-01'::date + hora_inicio, '2000-01-01'::date + hora_fin) WITH &&
  )
);
CREATE INDEX horarios_profesionales_prof ON horarios_profesionales (profesional_id, dia_semana);

-- Periodos sin atencion (vacaciones, congreso, imprevisto). Si hora_inicio y
-- hora_fin son NULL, bloquea los dias completos; si no, solo esa franja.
CREATE TABLE indisponibilidades (
  id                 serial PRIMARY KEY,
  profesional_id     integer NOT NULL REFERENCES profesionales(id),
  fecha_desde        date NOT NULL,
  fecha_hasta        date NOT NULL,
  hora_inicio        time,
  hora_fin           time,
  motivo             varchar(200) NOT NULL,
  creado_por         integer,
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion timestamptz,
  CHECK (fecha_hasta >= fecha_desde),
  CHECK ((hora_inicio IS NULL AND hora_fin IS NULL)
      OR (hora_inicio IS NOT NULL AND hora_fin IS NOT NULL
          AND hora_fin > hora_inicio AND fecha_desde = fecha_hasta))
);
CREATE INDEX indisponibilidades_prof ON indisponibilidades (profesional_id, fecha_desde, fecha_hasta);

-- -----------------------------------------------------------------------------
-- Usuarios (despues de profesionales por la FK)
-- -----------------------------------------------------------------------------

CREATE TABLE usuarios (
  id                    serial PRIMARY KEY,
  email                 varchar(150) NOT NULL,
  password_hash         text NOT NULL,
  rol_id                integer NOT NULL REFERENCES roles(id),
  profesional_id        integer UNIQUE REFERENCES profesionales(id),
  nombre                varchar(100) NOT NULL,
  apellido              varchar(100) NOT NULL,
  nombre_usuario        varchar(30) NOT NULL,
  cuil                  char(11) NOT NULL,
  activo                boolean NOT NULL DEFAULT true,
  debe_cambiar_password boolean NOT NULL DEFAULT false,
  -- Se incrementa al cambiar la contrasena o desactivar el usuario: invalida
  -- todas las sesiones abiertas que tengan la version anterior.
  sesion_version        integer NOT NULL DEFAULT 1,
  ultimo_acceso         timestamptz,
  fecha_creacion        timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion    timestamptz,
  fecha_baja            timestamptz,
  modificado_por        integer REFERENCES usuarios(id)
);
CREATE UNIQUE INDEX usuarios_email_unico ON usuarios (lower(email));
CREATE UNIQUE INDEX usuarios_nombre_usuario_unico ON usuarios (lower(nombre_usuario));
CREATE UNIQUE INDEX usuarios_cuil_unico ON usuarios (cuil);

ALTER TABLE profesionales
  ADD CONSTRAINT profesionales_modificado_por_fkey
  FOREIGN KEY (modificado_por) REFERENCES usuarios(id);
ALTER TABLE indisponibilidades
  ADD CONSTRAINT indisponibilidades_creado_por_fkey
  FOREIGN KEY (creado_por) REFERENCES usuarios(id);

CREATE TABLE password_resets (
  id          serial PRIMARY KEY,
  usuario_id  integer NOT NULL REFERENCES usuarios(id),
  token_hash  char(64) NOT NULL UNIQUE,
  expira_en   timestamptz NOT NULL,
  usado_en    timestamptz,
  fecha_creacion timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_usuario ON password_resets (usuario_id, fecha_creacion);

-- -----------------------------------------------------------------------------
-- Pacientes
-- -----------------------------------------------------------------------------

CREATE TABLE pacientes (
  id                     serial PRIMARY KEY,
  nombre                 varchar(100) NOT NULL,
  apellido               varchar(100) NOT NULL,
  dni                    varchar(8) NOT NULL UNIQUE,
  fecha_nacimiento       date NOT NULL,
  sexo                   varchar(20),
  email                  varchar(150) NOT NULL,
  telefono               varchar(20) NOT NULL,
  provincia_id           varchar(10) NOT NULL,
  provincia_nombre       varchar(100) NOT NULL,
  localidad_id           varchar(20) NOT NULL,
  localidad_nombre       varchar(100) NOT NULL,
  calle                  varchar(150),
  numero                 varchar(20),
  piso                   varchar(10),
  dpto                   varchar(10),
  codigo_postal          varchar(10),
  observaciones          text,
  activo                 boolean NOT NULL DEFAULT true,
  motivo_baja            varchar(200),
  fecha_baja             timestamptz,
  baja_por               integer REFERENCES usuarios(id),
  -- Profesional que lo registro (HU7 criterio 7): le da acceso a la ficha.
  registrado_por_profesional_id integer REFERENCES profesionales(id),
  creado_por             integer REFERENCES usuarios(id),
  fecha_creacion         timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion     timestamptz,
  modificado_por         integer REFERENCES usuarios(id)
);
CREATE INDEX pacientes_apellido ON pacientes (lower(apellido), lower(nombre));

CREATE TABLE paciente_obras_sociales (
  paciente_id     integer NOT NULL REFERENCES pacientes(id),
  obra_social_id  integer NOT NULL REFERENCES obras_sociales(id),
  numero_afiliado varchar(40),
  PRIMARY KEY (paciente_id, obra_social_id)
);

-- -----------------------------------------------------------------------------
-- Turnos
-- -----------------------------------------------------------------------------

CREATE TABLE turnos (
  id                 serial PRIMARY KEY,
  fecha              date NOT NULL,
  hora_inicio        time NOT NULL,
  hora_fin           time NOT NULL,
  paciente_id        integer NOT NULL REFERENCES pacientes(id),
  profesional_id     integer NOT NULL REFERENCES profesionales(id),
  consultorio_id     integer NOT NULL REFERENCES consultorios(id),
  especialidad_id    integer NOT NULL REFERENCES especialidades(id),
  estado             varchar(20) NOT NULL DEFAULT 'pendiente'
                     CHECK (estado IN ('pendiente', 'confirmado', 'atendido', 'ausente', 'cancelado')),
  motivo_consulta    varchar(500) NOT NULL,
  motivo_cancelacion varchar(300),
  cancelado_por      varchar(20)
                     CHECK (cancelado_por IN ('paciente', 'profesional', 'clinica', 'sistema')),
  creado_por         integer REFERENCES usuarios(id),
  modificado_por     integer REFERENCES usuarios(id),
  fecha_creacion     timestamptz NOT NULL DEFAULT now(),
  fecha_modificacion timestamptz,
  CHECK (hora_fin > hora_inicio),
  CHECK (estado <> 'cancelado' OR motivo_cancelacion IS NOT NULL),

  -- RNF-04: dos turnos activos no pueden superponerse para el mismo
  -- profesional, paciente ni consultorio, aunque se pidan al mismo tiempo.
  CONSTRAINT turnos_sin_superposicion_profesional EXCLUDE USING gist (
    profesional_id WITH =,
    tsrange(fecha + hora_inicio, fecha + hora_fin) WITH &&
  ) WHERE (estado IN ('pendiente', 'confirmado')),
  CONSTRAINT turnos_sin_superposicion_paciente EXCLUDE USING gist (
    paciente_id WITH =,
    tsrange(fecha + hora_inicio, fecha + hora_fin) WITH &&
  ) WHERE (estado IN ('pendiente', 'confirmado')),
  CONSTRAINT turnos_sin_superposicion_consultorio EXCLUDE USING gist (
    consultorio_id WITH =,
    tsrange(fecha + hora_inicio, fecha + hora_fin) WITH &&
  ) WHERE (estado IN ('pendiente', 'confirmado'))
);
CREATE INDEX turnos_fecha ON turnos (fecha, hora_inicio);
CREATE INDEX turnos_profesional_fecha ON turnos (profesional_id, fecha);
CREATE INDEX turnos_paciente ON turnos (paciente_id, fecha);
CREATE INDEX turnos_estado ON turnos (estado);

-- RN-11: historial inmutable de cada turno.
CREATE TABLE turno_historial (
  id          serial PRIMARY KEY,
  turno_id    integer NOT NULL REFERENCES turnos(id),
  accion      varchar(30) NOT NULL
              CHECK (accion IN ('alta', 'reprogramacion', 'modificacion', 'confirmacion',
                                'asistencia', 'correccion_asistencia', 'cancelacion')),
  usuario_id  integer REFERENCES usuarios(id),
  valor_anterior jsonb,
  valor_nuevo    jsonb,
  detalle     varchar(300),
  fecha       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX turno_historial_turno ON turno_historial (turno_id, fecha);

-- El historial no se edita ni se borra (HU44 criterio 3).
CREATE OR REPLACE FUNCTION turno_historial_inmutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial de turnos no se puede modificar';
END $$;

CREATE TRIGGER turno_historial_sin_cambios
  BEFORE UPDATE OR DELETE ON turno_historial
  FOR EACH ROW EXECUTE FUNCTION turno_historial_inmutable();
