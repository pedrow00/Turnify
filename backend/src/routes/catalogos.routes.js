const express = require('express');
const especialidades = require('../services/especialidad.service');
const consultorios = require('../services/consultorio.service');
const catalogo = require('../services/catalogo.service');
const { requireAuth, requireRole, ROLES } = require('../middlewares/auth');
const { responder } = require('./helpers');

const { ADMIN, SECRETARIA, PROFESIONAL } = ROLES;
const TODOS = [ADMIN, SECRETARIA, PROFESIONAL];

// ---------------------------------------------------------------------------
// Especialidades: consultan todos; gestiona solo el administrador.
// ---------------------------------------------------------------------------
const especialidadesRouter = express.Router();
especialidadesRouter.use(requireAuth);
especialidadesRouter.get('/', requireRole(...TODOS), responder((req) => especialidades.listar(req.user, req.query)));
especialidadesRouter.get('/:id', requireRole(ADMIN, SECRETARIA), responder((req) => especialidades.obtener(req.user, req.params.id)));
especialidadesRouter.post('/', requireRole(ADMIN), responder((req) => especialidades.crear(req.user, req.body ?? {}), 201));
especialidadesRouter.put('/:id', requireRole(ADMIN), responder((req) => especialidades.actualizar(req.user, req.params.id, req.body ?? {})));
especialidadesRouter.put(
  '/:id/estado',
  requireRole(ADMIN),
  responder((req) => especialidades.cambiarEstado(req.user, req.params.id, req.body ?? {}))
);

// ---------------------------------------------------------------------------
// Consultorios: consultan todos (el profesional, solo los asignados);
// gestiona solo el administrador.
// ---------------------------------------------------------------------------
const consultoriosRouter = express.Router();
consultoriosRouter.use(requireAuth);
consultoriosRouter.get('/', requireRole(...TODOS), responder((req) => consultorios.listar(req.user, req.query)));
consultoriosRouter.get('/:id', requireRole(...TODOS), responder((req) => consultorios.obtener(req.user, req.params.id)));
consultoriosRouter.get(
  '/:id/ocupacion',
  requireRole(...TODOS),
  responder((req) => consultorios.ocupacion(req.user, req.params.id, req.query))
);
consultoriosRouter.post('/', requireRole(ADMIN), responder((req) => consultorios.crear(req.user, req.body ?? {}), 201));
consultoriosRouter.put('/:id', requireRole(ADMIN), responder((req) => consultorios.actualizar(req.user, req.params.id, req.body ?? {})));
consultoriosRouter.put(
  '/:id/estado',
  requireRole(ADMIN),
  responder((req) => consultorios.cambiarEstado(req.user, req.params.id, req.body ?? {}))
);

// ---------------------------------------------------------------------------
// Obras sociales: consultan todos; gestiona el administrador.
// ---------------------------------------------------------------------------
const obrasRouter = express.Router();
obrasRouter.use(requireAuth);
obrasRouter.get('/', requireRole(...TODOS), responder((req) => catalogo.listarObrasSociales(req.query)));
obrasRouter.post('/', requireRole(ADMIN), responder((req) => catalogo.crearObraSocial(req.body ?? {}), 201));
obrasRouter.put('/:id', requireRole(ADMIN), responder((req) => catalogo.actualizarObraSocial(req.params.id, req.body ?? {})));
obrasRouter.put('/:id/estado', requireRole(ADMIN), responder((req) => catalogo.cambiarEstadoObraSocial(req.params.id, req.body ?? {})));

// ---------------------------------------------------------------------------
// Feriados (HU41): ven todos; gestiona el administrador.
// ---------------------------------------------------------------------------
const feriadosRouter = express.Router();
feriadosRouter.use(requireAuth);
feriadosRouter.get('/', requireRole(...TODOS), responder((req) => catalogo.listarFeriados(req.query)));
feriadosRouter.post('/', requireRole(ADMIN), responder((req) => catalogo.crearFeriado(req.body ?? {}), 201));
feriadosRouter.delete('/:id', requireRole(ADMIN), responder((req) => catalogo.eliminarFeriado(req.params.id)));

module.exports = { especialidadesRouter, consultoriosRouter, obrasRouter, feriadosRouter };
