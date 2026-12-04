const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const session = require('express-session');
require('dotenv').config({ quiet: true });

const { requestLogger, logger } = require('./utils/logger');
const { errorHandler, notFoundHandler } = require('./middlewares/errorHandler');
const authRoutes = require('./routes/auth.routes');
const usuariosRoutes = require('./routes/usuarios.routes');
const profesionalesRoutes = require('./routes/profesionales.routes');
const pacientesRoutes = require('./routes/pacientes.routes');
const {
  especialidadesRouter,
  consultoriosRouter,
  obrasRouter,
  feriadosRouter,
} = require('./routes/catalogos.routes');
const {
  turnosRouter,
  agendaRouter,
  horariosRouter,
  indisponibilidadesRouter,
  dashboardRouter,
} = require('./routes/agenda.routes');

const isProduction = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret && isProduction) {
  throw new Error('SESSION_SECRET es obligatorio cuando NODE_ENV=production');
}
if (!sessionSecret && process.env.NODE_ENV !== 'test') {
  logger.warn('SESSION_SECRET no definida: se usa un valor de desarrollo');
}

const app = express();
app.disable('x-powered-by');

// Detras de un proxy (Render, Railway, Nginx) hace falta para que la cookie
// secure y el limite por IP vean el protocolo y la IP reales.
if (isProduction) app.set('trust proxy', 1);

// En desarrollo Vite redirige /api al backend (mismo origen). CORS queda para
// cuando el frontend se sirve desde otro dominio.
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(','), credentials: true }));
}

app.use(express.json({ limit: '3mb' }));
if (process.env.NODE_ENV !== 'test') app.use(requestLogger);

app.use(
  session({
    name: authRoutes.COOKIE,
    secret: sessionSecret || 'turnify-dev-secret',
    resave: false,
    saveUninitialized: false,
    // rolling: cada request renueva el vencimiento, asi la sesion expira
    // tras 8 horas de inactividad (HU29 criterio 7).
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge: 8 * 60 * 60 * 1000,
    },
  })
);

const api = express.Router();
api.get('/health', (req, res) => res.json({ ok: true }));
api.use('/auth', authRoutes);
api.use('/usuarios', usuariosRoutes);
api.use('/profesionales', profesionalesRoutes);
api.use('/pacientes', pacientesRoutes);
api.use('/especialidades', especialidadesRouter);
api.use('/consultorios', consultoriosRouter);
api.use('/obras-sociales', obrasRouter);
api.use('/feriados', feriadosRouter);
api.use('/turnos', turnosRouter);
api.use('/agenda', agendaRouter);
api.use('/horarios', horariosRouter);
api.use('/indisponibilidades', indisponibilidadesRouter);
api.use('/dashboard', dashboardRouter);
api.use(notFoundHandler);

app.use('/api', api);

// En produccion el backend sirve el build del frontend (un solo servicio).
const distPath = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (isProduction && fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(distPath, 'index.html')));
} else {
  app.get('/', (req, res) => res.send('API Turnify funcionando. Endpoints bajo /api'));
}

app.use(errorHandler);

module.exports = app;
