# Turnify

Sistema de gestión de turnos para clínicas: agenda en tiempo real, pacientes,
profesionales, consultorios, horarios, ausencias y feriados, con permisos por
rol y registro de cada cambio.

- **Backend:** Node.js 20+ · Express 5 · PostgreSQL 14+ (`pg`)
- **Frontend:** React 19 · Vite · React Router · FullCalendar · lucide-react
- **Seguridad:** sesiones con cookie `httpOnly`, contraseñas con `bcrypt`,
  permisos validados en el backend, límite de intentos de login
- **Pruebas:** 92 pruebas automáticas de la API (`node:test` + `supertest`)

## Puesta en marcha

Requisitos: Node.js 20 o superior y PostgreSQL 14 o superior.

```bash
# 1. Backend
cd backend
npm install
cp .env.example .env        # PowerShell: Copy-Item .env.example .env  (ajustar DB_PASSWORD)
npm run db:reset            # crea la base, las tablas y los datos demo
npm run dev                 # API en http://localhost:3000

# 2. Frontend (otra terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

En desarrollo, Vite redirige `/api` al backend (ver `frontend/vite.config.js`),
así que no hace falta configurar CORS.

> `npm run db:reset` **borra** la base indicada en `DB_NAME` y la vuelve a crear.
> `npm run db:setup` hace lo mismo solo si la base está vacía.

## Usuarios demo

Contraseña de todos: **`Turnify2026!`** · Se puede entrar con usuario, email o CUIL.

| Rol | Usuario | Qué ver |
|---|---|---|
| Administrador | `ana.gomez` | Todo: usuarios, catálogos, feriados, reportes |
| Secretaria | `carla.lopez` | Agenda de todos, turnos, pacientes, horarios de profesionales |
| Profesional | `juan.puguita` | Solo su agenda, sus turnos, sus horarios y sus pacientes |
| Profesional | `laura.benitez`, `martin.sosa`, `sofia.herrera`, `valeria.quiroga`, `diego.romero` | Otras agendas |
| Secretaria inactiva | `rocio.paz` | Muestra el bloqueo de cuentas desactivadas |

El seed genera unas 500 citas relativas a la fecha actual (tres semanas hacia
atrás y dos hacia adelante), así la demo siempre tiene historia y agenda futura.
Incluye feriados nacionales, un congreso (indisponibilidad de varios días) y un
trámite (indisponibilidad de una franja).

## Roles y permisos

| Acción | Admin | Secretaria | Profesional |
|---|---|---|---|
| Gestionar usuarios | ✔ | — | — |
| Registrar / inhabilitar profesional | ✔ | — | — |
| Modificar ficha de profesional | ✔ | ✔ | Solo contacto propio |
| Especialidades, consultorios, obras sociales, feriados | ✔ | Consulta | Consulta de lo propio |
| Registrar pacientes | ✔ | ✔ | ✔ |
| Modificar pacientes | ✔ | ✔ | Solo sus pacientes |
| Dar de baja pacientes · corregir DNI | ✔ | — | — |
| Horarios e indisponibilidades | De todos | De todos | Solo los propios |
| Turnos: dar, reprogramar, confirmar, cancelar, asistencia | De todos | De todos | Solo los propios |
| Corregir Atendido/Ausente (48 h) | ✔ | ✔ | — |
| Reportes | ✔ | — | — |

Los permisos se validan en la API (responde 403, o 404 si un profesional pide
un recurso ajeno). El frontend solo oculta lo que no corresponde.

## Reglas principales

- **Estados del turno:** Pendiente → Confirmado → Atendido / Ausente, o Cancelado.
  Reprogramar vuelve el turno a Pendiente. Los turnos nunca se borran.
- **Disponibilidad:** se calcula al momento con las franjas del profesional, su
  duración de turno (10 a 60 min), feriados, indisponibilidades y turnos activos.
- **Consultorio automático:** el de la franja; si no admite la especialidad o
  está ocupado, otro asignado al profesional. Admin y secretaria pueden elegirlo.
- **Concurrencia:** la base impide dos turnos superpuestos del mismo
  profesional, paciente o consultorio con restricciones de exclusión, aunque se
  pidan al mismo tiempo.
- **Baja lógica:** pacientes, profesionales, consultorios, especialidades y
  usuarios se desactivan; al dar de baja con turnos futuros, el sistema muestra
  la lista y los cancela solo si se confirma.
- **Historial:** cada alta, reprogramación, cambio de estado y cancelación
  queda registrado con usuario, fecha, valor anterior y nuevo (no editable).
- **Contraseñas:** mínimo 8 caracteres con letras y números. Las iniciales y
  temporales se cambian obligatoriamente al ingresar. Cambiar la contraseña
  cierra las demás sesiones. Recuperación por email con enlace de un solo uso
  que vence en 30 minutos.

## Scripts

### Backend (`cd backend`)

| Comando | Qué hace |
|---|---|
| `npm run dev` | API con recarga automática |
| `npm start` | API en modo normal |
| `npm run db:setup` | Crea la base y carga los datos demo si está vacía |
| `npm run db:reset` | Borra y recrea todo con los datos demo |
| `npm test` | Pruebas automáticas (usan la base `turnify_test`, nunca la de desarrollo) |
| `npm run user:create -- …` | Crea un admin/secretaria o recupera el acceso (ver `scripts/create-user.js`) |

### Frontend (`cd frontend`)

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción en `dist/` |
| `npm run lint` | ESLint |

## Producción (un solo servicio)

```bash
cd frontend && npm run build
cd ../backend && NODE_ENV=production SESSION_SECRET=... npm start
```

Con `NODE_ENV=production` el backend sirve `frontend/dist` y la API en `/api`.

## Estructura

```
backend/
  db/schema.sql           estructura completa (tablas, restricciones, funciones)
  db/seed.sql             catálogos y datos de demostración
  scripts/                db-setup.js · create-user.js
  src/
    app.js                middlewares, sesión y montaje de rutas (/api)
    middlewares/          autenticación por rol y manejo de errores
    routes/               endpoints y permisos por rol
    services/             reglas de negocio y SQL
      disponibilidad.service.js   motor de agenda (RN-06, RN-07, RN-10)
      turno.service.js            alta, reprogramación y estados (RN-08, RN-11)
    utils/                validaciones (RN-03), fechas, email, errores
  test/                   pruebas de auth, matriz de permisos y turnos
frontend/
  src/
    components/ui/        sistema de diseño (botones, formularios, modales…)
    components/turnos/    detalle, reprogramar, cancelar, selector de horarios
    components/…          pacientes y profesionales reutilizables
    pages/                pantallas por módulo
    lib/                  cliente HTTP, permisos, estados y formatos
    styles/               tokens de diseño, estilos y calendario
```
