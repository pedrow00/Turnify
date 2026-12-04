const express = require('express');
const turnos = require('../services/turno.service');
const horarios = require('../services/horario.service');
const disponibilidad = require('../services/disponibilidad.service');
const dashboard = require('../services/dashboard.service');
const { requireAuth, requireRole, ROLES } = require('../middlewares/auth');
const { responder } = require('./helpers');

const { ADMIN, SECRETARIA, PROFESIONAL } = ROLES;
const TODOS = [ADMIN, SECRETARIA, PROFESIONAL];

// ---------------------------------------------------------------------------
// Turnos: los tres roles; el profesional solo los propios (lo resuelve el
// servicio). No existe DELETE: los turnos solo se cancelan (HU22 criterio 5).
// ---------------------------------------------------------------------------
const turnosRouter = express.Router();
turnosRouter.use(requireAuth, requireRole(...TODOS));
turnosRouter.get('/', responder((req) => turnos.listar(req.user, req.query)));
turnosRouter.get('/:id', responder((req) => turnos.obtener(req.user, req.params.id)));
turnosRouter.post('/', responder((req) => turnos.crear(req.user, req.body ?? {}), 201));
turnosRouter.put('/:id', responder((req) => turnos.actualizar(req.user, req.params.id, req.body ?? {})));
turnosRouter.post('/:id/confirmar', responder((req) => turnos.confirmar(req.user, req.params.id)));
turnosRouter.post('/:id/cancelar', responder((req) => turnos.cancelar(req.user, req.params.id, req.body ?? {})));
turnosRouter.post('/:id/asistencia', responder((req) => turnos.registrarAsistencia(req.user, req.params.id, req.body ?? {})));

// ---------------------------------------------------------------------------
// Agenda y disponibilidad (HU23, HU24)
// ---------------------------------------------------------------------------
const agendaRouter = express.Router();
agendaRouter.use(requireAuth, requireRole(...TODOS));
agendaRouter.get('/disponibilidad', responder((req) => disponibilidad.disponibilidadProfesional(req.user, req.query)));
agendaRouter.get('/proximos', responder((req) => disponibilidad.proximosLibres(req.user, req.query)));
agendaRouter.get('/rango', responder((req) => disponibilidad.agendaRango(req.user, req.query)));

// ---------------------------------------------------------------------------
// Horarios de atencion (HU15-HU18) e indisponibilidades (HU37)
// ---------------------------------------------------------------------------
const horariosRouter = express.Router();
horariosRouter.use(requireAuth, requireRole(...TODOS));
horariosRouter.get('/', responder((req) => horarios.listar(req.user, req.query)));
horariosRouter.post('/', responder((req) => horarios.crear(req.user, req.body ?? {}), 201));
horariosRouter.put('/:id', responder((req) => horarios.actualizar(req.user, req.params.id, req.body ?? {})));
horariosRouter.delete('/:id', responder((req) => horarios.eliminar(req.user, req.params.id)));

const indisponibilidadesRouter = express.Router();
indisponibilidadesRouter.use(requireAuth, requireRole(...TODOS));
indisponibilidadesRouter.get('/', responder((req) => horarios.listarIndisponibilidades(req.user, req.query)));
indisponibilidadesRouter.post('/', responder((req) => horarios.crearIndisponibilidad(req.user, req.body ?? {}), 201));
indisponibilidadesRouter.put('/:id', responder((req) => horarios.actualizarIndisponibilidad(req.user, req.params.id, req.body ?? {})));
indisponibilidadesRouter.delete('/:id', responder((req) => horarios.eliminarIndisponibilidad(req.user, req.params.id)));

// ---------------------------------------------------------------------------
// Inicio y reportes
// ---------------------------------------------------------------------------
const dashboardRouter = express.Router();
dashboardRouter.use(requireAuth);
dashboardRouter.get('/resumen', requireRole(...TODOS), responder((req) => dashboard.resumen(req.user)));
dashboardRouter.get('/reportes', requireRole(ADMIN), responder((req) => dashboard.reportes(req.query)));

module.exports = { turnosRouter, agendaRouter, horariosRouter, indisponibilidadesRouter, dashboardRouter };
