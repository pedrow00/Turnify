-- =============================================================================
-- Turnify: datos iniciales y de demostracion
--
-- Se aplica sobre una base recien creada con schema.sql (npm run db:setup).
-- Todos los datos de personas son inventados.
--
-- Los usuarios se insertan con un hash provisorio; scripts/db-setup.js le
-- asigna despues la contrasena demo con bcrypt (no hay hashes en el repo).
--
-- Los turnos se generan relativos a la fecha actual: siempre hay historia
-- (atendidos, ausentes, cancelados) y agenda futura (pendientes, confirmados).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Roles
-- -----------------------------------------------------------------------------
INSERT INTO roles (id, nombre, etiqueta) VALUES
  (1, 'admin', 'Administrador'),
  (2, 'secretaria', 'Secretaria'),
  (3, 'profesional', 'Profesional');

-- -----------------------------------------------------------------------------
-- Catalogos
-- -----------------------------------------------------------------------------
INSERT INTO especialidades (nombre, descripcion) VALUES
  ('Clínica Médica', 'Atención integral del adulto'),
  ('Cardiología', 'Corazón y sistema circulatorio'),
  ('Pediatría', 'Atención de niños y adolescentes'),
  ('Traumatología', 'Huesos, articulaciones y músculos'),
  ('Dermatología', 'Piel, cabello y uñas'),
  ('Ginecología', 'Salud de la mujer'),
  ('Psicología', 'Salud mental y acompañamiento terapéutico'),
  ('Oftalmología', 'Salud visual');

INSERT INTO obras_sociales (nombre) VALUES
  ('OSDE'), ('IOMA'), ('PAMI'), ('Swiss Medical'), ('Galeno'), ('OSECAC'), ('Medifé');

-- Feriados nacionales de este año y el proximo.
INSERT INTO feriados (fecha, descripcion)
SELECT make_date(anio, mes, dia), descripcion
  FROM generate_series(extract(year FROM hoy_ar())::int, extract(year FROM hoy_ar())::int + 1) AS anio
 CROSS JOIN (VALUES
   (1, 1, 'Año Nuevo'),
   (3, 24, 'Día Nacional de la Memoria por la Verdad y la Justicia'),
   (4, 2, 'Día del Veterano y de los Caídos en Malvinas'),
   (5, 1, 'Día del Trabajador'),
   (5, 25, 'Día de la Revolución de Mayo'),
   (6, 20, 'Paso a la Inmortalidad del General Manuel Belgrano'),
   (7, 9, 'Día de la Independencia'),
   (12, 8, 'Día de la Inmaculada Concepción de María'),
   (12, 25, 'Navidad')
 ) AS f (mes, dia, descripcion);

-- -----------------------------------------------------------------------------
-- Consultorios y especialidades admitidas
-- -----------------------------------------------------------------------------
INSERT INTO consultorios (numero, piso, ubicacion) VALUES
  ('101', '1', 'Ala Norte'),
  ('102', '1', 'Ala Norte'),
  ('201', '2', 'Ala Sur'),
  ('202', '2', 'Ala Sur'),
  ('203', '2', 'Ala Sur'),
  ('301', '3', 'Ala Este');

INSERT INTO consultorio_especialidades (consultorio_id, especialidad_id)
SELECT c.id, e.id
  FROM (VALUES
    ('101', 'Clínica Médica'), ('101', 'Cardiología'),
    ('102', 'Clínica Médica'), ('102', 'Pediatría'),
    ('201', 'Traumatología'), ('201', 'Clínica Médica'),
    ('202', 'Dermatología'), ('202', 'Ginecología'),
    ('203', 'Psicología'),
    ('301', 'Oftalmología')
  ) AS v (consultorio, especialidad)
  JOIN consultorios c ON c.numero = v.consultorio
  JOIN especialidades e ON e.nombre = v.especialidad;

-- -----------------------------------------------------------------------------
-- Profesionales
-- -----------------------------------------------------------------------------
INSERT INTO profesionales (nombre, apellido, sexo, cuil, email, telefono, calle, numero, codigo_postal,
                           provincia_nombre, localidad_nombre, duracion_turno) VALUES
  ('Juan', 'Puguita', 'Masculino', '20345678906', 'juan.puguita@turnify.test', '3515561220',
   'Mitre', '1562', '5000', 'Córdoba', 'Córdoba', 15),
  ('Laura', 'Benítez', 'Femenino', '27334441119', 'laura.benitez@turnify.test', '3515567788',
   'Belgrano', '845', '5000', 'Córdoba', 'Córdoba', 20),
  ('Martín', 'Sosa', 'Masculino', '20298887771', 'martin.sosa@turnify.test', '3515543210',
   'Av. Colón', '2350', '5000', 'Córdoba', 'Córdoba', 20),
  ('Sofía', 'Herrera', 'Femenino', '27362224441', 'sofia.herrera@turnify.test', '3515532145',
   'Duarte Quirós', '410', '5000', 'Córdoba', 'Córdoba', 15),
  ('Valeria', 'Quiroga', 'Femenino', '27354447776', 'valeria.quiroga@turnify.test', '3515598741',
   'Chacabuco', '1120', '5000', 'Córdoba', 'Córdoba', 30),
  ('Diego', 'Romero', 'Masculino', '20329991114', 'diego.romero@turnify.test', '3515514789',
   'Obispo Trejo', '320', '5000', 'Córdoba', 'Córdoba', 45);

INSERT INTO profesional_especialidades (profesional_id, especialidad_id, matricula, es_principal)
SELECT p.id, e.id, v.matricula, v.principal
  FROM (VALUES
    ('20345678906', 'Clínica Médica', 'MP 3562', true),
    ('20345678906', 'Cardiología', 'MP 3563', false),
    ('27334441119', 'Pediatría', 'MP 4120', true),
    ('27334441119', 'Clínica Médica', 'MP 4121', false),
    ('20298887771', 'Traumatología', 'MP 3892', true),
    ('27362224441', 'Dermatología', 'MP 5011', true),
    ('27354447776', 'Ginecología', 'MP 5230', true),
    ('20329991114', 'Psicología', 'MN 7781', true)
  ) AS v (cuil, especialidad, matricula, principal)
  JOIN profesionales p ON p.cuil = v.cuil
  JOIN especialidades e ON e.nombre = v.especialidad;

INSERT INTO profesional_consultorios (profesional_id, consultorio_id)
SELECT p.id, c.id
  FROM (VALUES
    ('20345678906', '101'), ('20345678906', '102'),
    ('27334441119', '102'),
    ('20298887771', '201'),
    ('27362224441', '202'),
    ('27354447776', '202'),
    ('20329991114', '203')
  ) AS v (cuil, consultorio)
  JOIN profesionales p ON p.cuil = v.cuil
  JOIN consultorios c ON c.numero = v.consultorio;

-- Franjas semanales (1 = lunes ... 6 = sabado).
INSERT INTO horarios_profesionales (profesional_id, consultorio_id, dia_semana, hora_inicio, hora_fin)
SELECT p.id, c.id, v.dia, v.inicio::time, v.fin::time
  FROM (VALUES
    ('20345678906', '101', 1, '08:00', '12:00'),
    ('20345678906', '101', 3, '08:00', '12:00'),
    ('20345678906', '102', 5, '08:00', '14:00'),
    ('27334441119', '102', 2, '09:00', '13:00'),
    ('27334441119', '102', 4, '09:00', '13:00'),
    ('20298887771', '201', 3, '10:00', '17:00'),
    ('20298887771', '201', 4, '15:00', '20:00'),
    ('27362224441', '202', 1, '14:00', '18:00'),
    ('27362224441', '202', 3, '14:00', '18:00'),
    ('27354447776', '202', 2, '08:00', '12:00'),
    ('27354447776', '202', 4, '08:00', '12:00'),
    ('20329991114', '203', 1, '15:00', '20:15'),
    ('20329991114', '203', 2, '15:00', '20:15'),
    ('20329991114', '203', 5, '15:00', '20:15'),
    ('20329991114', '203', 6, '09:00', '12:00')
  ) AS v (cuil, consultorio, dia, inicio, fin)
  JOIN profesionales p ON p.cuil = v.cuil
  JOIN consultorios c ON c.numero = v.consultorio;

-- Indisponibilidades: un congreso (dias completos) y un tramite (una franja).
INSERT INTO indisponibilidades (profesional_id, fecha_desde, fecha_hasta, motivo)
SELECT id, hoy_ar() + 8, hoy_ar() + 10, 'Congreso Argentino de Traumatología'
  FROM profesionales WHERE cuil = '20298887771';

INSERT INTO indisponibilidades (profesional_id, fecha_desde, fecha_hasta, hora_inicio, hora_fin, motivo)
SELECT id, d, d, '14:00', '15:00', 'Trámite personal'
  FROM profesionales,
       LATERAL (SELECT hoy_ar() + 7 + ((1 - extract(isodow FROM hoy_ar())::int + 7) % 7) AS d) x
 WHERE cuil = '27362224441';

-- -----------------------------------------------------------------------------
-- Usuarios (hash provisorio: lo reemplaza db-setup.js)
-- -----------------------------------------------------------------------------
INSERT INTO usuarios (email, password_hash, rol_id, profesional_id, nombre, apellido, nombre_usuario, cuil, activo)
SELECT v.email, 'pendiente', r.id, p.id, v.nombre, v.apellido, v.usuario, v.cuil, v.activo
  FROM (VALUES
    ('admin@turnify.test', 'admin', NULL, 'Ana', 'Gómez', 'ana.gomez', '27381112220', true),
    ('secretaria@turnify.test', 'secretaria', NULL, 'Carla', 'López', 'carla.lopez', '27326667779', true),
    ('lucia.mendez@turnify.test', 'secretaria', NULL, 'Lucía', 'Méndez', 'lucia.mendez', '27312223339', true),
    ('rocio.paz@turnify.test', 'secretaria', NULL, 'Rocío', 'Paz', 'rocio.paz', '27293335554', false),
    ('profesional@turnify.test', 'profesional', '20345678906', 'Juan', 'Puguita', 'juan.puguita', '20345678906', true),
    ('laura.benitez@turnify.test', 'profesional', '27334441119', 'Laura', 'Benítez', 'laura.benitez', '27334441119', true),
    ('martin.sosa@turnify.test', 'profesional', '20298887771', 'Martín', 'Sosa', 'martin.sosa', '20298887771', true),
    ('sofia.herrera@turnify.test', 'profesional', '27362224441', 'Sofía', 'Herrera', 'sofia.herrera', '27362224441', true),
    ('valeria.quiroga@turnify.test', 'profesional', '27354447776', 'Valeria', 'Quiroga', 'valeria.quiroga', '27354447776', true),
    ('diego.romero@turnify.test', 'profesional', '20329991114', 'Diego', 'Romero', 'diego.romero', '20329991114', true)
  ) AS v (email, rol, cuil_profesional, nombre, apellido, usuario, cuil, activo)
  JOIN roles r ON r.nombre = v.rol
  LEFT JOIN profesionales p ON p.cuil = v.cuil_profesional;

UPDATE usuarios SET fecha_baja = now() - interval '20 days' WHERE NOT activo;

-- -----------------------------------------------------------------------------
-- Pacientes
-- -----------------------------------------------------------------------------
INSERT INTO pacientes (nombre, apellido, dni, fecha_nacimiento, sexo, email, telefono,
                       provincia_id, provincia_nombre, localidad_id, localidad_nombre,
                       calle, numero, codigo_postal, observaciones, creado_por)
SELECT v.*, (SELECT id FROM usuarios WHERE nombre_usuario = 'carla.lopez')
  FROM (VALUES
    ('Omar', 'Varela', '35956123', DATE '1990-04-08', 'Masculino', 'omar.varela@correo.test', '3514895754',
     '14', 'Córdoba', '14014010', 'Córdoba', '9 de Julio', '564', '5000', NULL),
    ('Héctor', 'Domínguez', '11566489', DATE '1952-11-22', 'Masculino', 'hector.dominguez@correo.test', '3514689564',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Av. Colón', '1050', '5000', 'Hipertenso. Controla presión mensualmente.'),
    ('Lucía', 'Fernández', '41258736', DATE '1998-02-17', 'Femenino', 'lucia.fernandez@correo.test', '3415551234',
     '82', 'Santa Fe', '82084270', 'Rosario', 'Rioja', '1240', '2000', NULL),
    ('Mateo', 'Ríos', '38965412', DATE '1995-06-30', 'Masculino', 'mateo.rios@correo.test', '2615559876',
     '50', 'Mendoza', '50007010', 'Mendoza', 'San Martín', '890', '5500', 'Alergia a la penicilina.'),
    ('Valentina', 'Acosta', '45123987', DATE '2012-09-03', 'Femenino', 'familia.acosta@correo.test', '3515557412',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Ituzaingó', '230', '5000', 'Concurre con su madre.'),
    ('Tomás', 'Gutiérrez', '47852369', DATE '2016-01-15', 'Masculino', 'familia.gutierrez@correo.test', '3515558523',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Caseros', '1500', '5000', NULL),
    ('Marta', 'Sánchez', '13456789', DATE '1958-07-12', 'Femenino', 'marta.sanchez@correo.test', '3515559634',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Rondeau', '77', '5000', 'Diabetes tipo 2.'),
    ('Javier', 'Molina', '30987654', DATE '1984-03-25', 'Masculino', 'javier.molina@correo.test', '3515550745',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Av. Vélez Sarsfield', '2100', '5000', NULL),
    ('Camila', 'Torres', '40123456', DATE '1997-12-05', 'Femenino', 'camila.torres@correo.test', '3515551856',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Independencia', '960', '5000', NULL),
    ('Ricardo', 'Peralta', '22333444', DATE '1971-05-19', 'Masculino', 'ricardo.peralta@correo.test', '3515552967',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Santa Rosa', '1845', '5000', 'Operado de rodilla en 2023.'),
    ('Florencia', 'Castro', '36741258', DATE '1992-10-28', 'Femenino', 'florencia.castro@correo.test', '3515553078',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Paraná', '455', '5000', NULL),
    ('Andrés', 'Vega', '33852147', DATE '1988-08-14', 'Masculino', 'andres.vega@correo.test', '3515554189',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Jujuy', '1290', '5000', NULL),
    ('Paula', 'Medina', '39963258', DATE '1996-01-09', 'Femenino', 'paula.medina@correo.test', '3515555290',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Tucumán', '640', '5000', NULL),
    ('Gustavo', 'Luna', '25147896', DATE '1976-04-30', 'Masculino', 'gustavo.luna@correo.test', '3515556301',
     '14', 'Córdoba', '14014010', 'Córdoba', 'La Rioja', '310', '5000', NULL),
    ('Elena', 'Ortiz', '16258963', DATE '1963-02-11', 'Femenino', 'elena.ortiz@correo.test', '3515557412',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Sucre', '1500', '5000', NULL),
    ('Nicolás', 'Rojas', '42369874', DATE '2000-11-23', 'Masculino', 'nicolas.rojas@correo.test', '3515558523',
     '14', 'Córdoba', '14014010', 'Córdoba', 'Corrientes', '88', '5000', NULL)
  ) AS v;

-- Un paciente dado de baja, para mostrar la baja logica.
INSERT INTO pacientes (nombre, apellido, dni, fecha_nacimiento, sexo, email, telefono,
                       provincia_id, provincia_nombre, localidad_id, localidad_nombre,
                       activo, motivo_baja, fecha_baja, baja_por, creado_por)
SELECT 'Raúl', 'Benítez', '10987321', DATE '1949-06-02', 'Masculino', 'raul.benitez@correo.test', '3515559999',
       '14', 'Córdoba', '14014010', 'Córdoba', false, 'Se mudó a otra provincia', now() - interval '40 days',
       u.id, u.id
  FROM usuarios u WHERE u.nombre_usuario = 'ana.gomez';

INSERT INTO paciente_obras_sociales (paciente_id, obra_social_id, numero_afiliado)
SELECT p.id, o.id, v.afiliado
  FROM (VALUES
    ('35956123', 'OSDE', '61-445566-02'),
    ('11566489', 'PAMI', '150987654321'),
    ('41258736', 'IOMA', '2045778/01'),
    ('38965412', 'Swiss Medical', '80012345'),
    ('45123987', 'OSDE', '61-778899-03'),
    ('47852369', 'Galeno', '4455667'),
    ('13456789', 'PAMI', '150123456789'),
    ('30987654', 'OSECAC', '22-998877'),
    ('40123456', 'Medifé', 'MF-552211'),
    ('22333444', 'Swiss Medical', '80098765'),
    ('36741258', 'OSDE', '61-112233-01'),
    ('16258963', 'PAMI', '150555666777')
  ) AS v (dni, obra, afiliado)
  JOIN pacientes p ON p.dni = v.dni
  JOIN obras_sociales o ON o.nombre = v.obra;

-- -----------------------------------------------------------------------------
-- Turnos: tres semanas hacia atras y dos hacia adelante
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_secretaria int := (SELECT id FROM usuarios WHERE nombre_usuario = 'carla.lopez');
  v_ahora      timestamp := ahora_ar();
  v_motivos    text[] := ARRAY[
    'Control de rutina', 'Consulta por dolor persistente', 'Seguimiento de tratamiento',
    'Primera consulta', 'Revisión de estudios', 'Renovación de receta', 'Control anual',
    'Consulta por síntomas recientes', 'Certificado de aptitud física', 'Control post tratamiento'];
  v_pacientes  int[] := ARRAY(SELECT id FROM pacientes WHERE activo ORDER BY id);
  v_dia        date;
  v_franja     record;
  v_inicio     time;
  v_fin        time;
  v_especialidad int;
  v_estado     text;
  v_turno      int;
  v_r          float;
  v_prob       float;
BEGIN
  PERFORM setseed(0.4242);

  FOR v_dia IN SELECT d::date FROM generate_series(hoy_ar() - 21, hoy_ar() + 14, interval '1 day') d LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM feriados WHERE fecha = v_dia);

    FOR v_franja IN
      SELECT h.*, p.duracion_turno,
             (SELECT pe.especialidad_id FROM profesional_especialidades pe
               WHERE pe.profesional_id = h.profesional_id AND pe.es_principal) AS principal
        FROM horarios_profesionales h JOIN profesionales p ON p.id = h.profesional_id
       WHERE h.dia_semana = extract(isodow FROM v_dia)
    LOOP
      v_inicio := v_franja.hora_inicio;
      WHILE v_inicio + make_interval(mins => v_franja.duracion_turno) <= v_franja.hora_fin LOOP
        v_fin := v_inicio + make_interval(mins => v_franja.duracion_turno);

        -- Ocupacion: mas alta en los dias proximos, como en una agenda real.
        v_prob := CASE WHEN v_dia <= hoy_ar() + 3 THEN 0.62 ELSE 0.38 END;
        IF random() < v_prob
           AND NOT EXISTS (
             SELECT 1 FROM indisponibilidades i
              WHERE i.profesional_id = v_franja.profesional_id
                AND v_dia BETWEEN i.fecha_desde AND i.fecha_hasta
                AND (i.hora_inicio IS NULL OR (i.hora_inicio < v_fin AND v_inicio < i.hora_fin)))
        THEN
          -- Juan Puguita atiende tambien Cardiologia en el consultorio 101.
          v_especialidad := v_franja.principal;
          IF random() < 0.3 THEN
            SELECT pe.especialidad_id INTO v_especialidad
              FROM profesional_especialidades pe
              JOIN consultorio_especialidades ce
                ON ce.especialidad_id = pe.especialidad_id AND ce.consultorio_id = v_franja.consultorio_id
             WHERE pe.profesional_id = v_franja.profesional_id AND NOT pe.es_principal
             LIMIT 1;
            v_especialidad := COALESCE(v_especialidad, v_franja.principal);
          END IF;

          v_r := random();
          IF v_dia + v_inicio <= v_ahora THEN
            v_estado := CASE WHEN v_r < 0.74 THEN 'atendido' WHEN v_r < 0.88 THEN 'ausente' ELSE 'cancelado' END;
          ELSE
            v_estado := CASE
              WHEN v_r < 0.07 THEN 'cancelado'
              WHEN v_dia <= hoy_ar() + 2 AND v_r < 0.75 THEN 'confirmado'
              WHEN v_r < 0.35 THEN 'confirmado'
              ELSE 'pendiente' END;
          END IF;

          INSERT INTO turnos (fecha, hora_inicio, hora_fin, paciente_id, profesional_id, consultorio_id,
                              especialidad_id, estado, motivo_consulta, motivo_cancelacion, cancelado_por,
                              creado_por, modificado_por, fecha_creacion)
          VALUES (v_dia, v_inicio, v_fin,
                  v_pacientes[1 + floor(random() * array_length(v_pacientes, 1))::int],
                  v_franja.profesional_id, v_franja.consultorio_id, v_especialidad, v_estado,
                  v_motivos[1 + floor(random() * array_length(v_motivos, 1))::int],
                  CASE WHEN v_estado = 'cancelado' THEN 'El paciente avisó que no puede asistir' END,
                  CASE WHEN v_estado = 'cancelado' THEN 'paciente' END,
                  v_secretaria, v_secretaria,
                  LEAST(now() - interval '1 hour', (v_dia - 7 + v_inicio)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'))
          ON CONFLICT DO NOTHING
          RETURNING id INTO v_turno;

          IF v_turno IS NOT NULL THEN
            INSERT INTO turno_historial (turno_id, accion, usuario_id, valor_nuevo, fecha)
            VALUES (v_turno, 'alta', v_secretaria,
                    jsonb_build_object('fecha', v_dia, 'hora_inicio', to_char(v_inicio, 'HH24:MI'), 'estado', 'pendiente'),
                    LEAST(now() - interval '1 hour', (v_dia - 7 + v_inicio)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'));
            IF v_estado <> 'pendiente' THEN
              INSERT INTO turno_historial (turno_id, accion, usuario_id, valor_anterior, valor_nuevo, detalle, fecha)
              VALUES (v_turno,
                      CASE v_estado WHEN 'confirmado' THEN 'confirmacion'
                                    WHEN 'cancelado' THEN 'cancelacion' ELSE 'asistencia' END,
                      v_secretaria,
                      jsonb_build_object('estado', 'pendiente'),
                      jsonb_build_object('estado', v_estado),
                      CASE WHEN v_estado = 'cancelado' THEN 'El paciente avisó que no puede asistir (solicitado por: paciente)' END,
                      LEAST(now(), (v_dia + v_inicio)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'
                                     + CASE WHEN v_estado IN ('atendido', 'ausente') THEN interval '30 minutes'
                                            ELSE interval '-2 days' END));
            END IF;
          END IF;
          v_turno := NULL;
        END IF;

        v_inicio := v_fin;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

COMMIT;
