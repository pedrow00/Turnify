const express = require('express');
const servicio = require('../services/profesional.service');
const { requireAuth, requireRole, ROLES } = require('../middlewares/auth');
const { responder } = require('./helpers');

const { ADMIN, SECRETARIA, PROFESIONAL } = ROLES;
const router = express.Router();
router.use(requireAuth);

// Consultar: todos (el profesional, solo su ficha; lo filtra el servicio).
router.get('/', requireRole(ADMIN, SECRETARIA, PROFESIONAL), responder((req) => servicio.listar(req.user, req.query)));
router.get(
  '/para-turnos',
  requireRole(ADMIN, SECRETARIA, PROFESIONAL),
  responder((req) => servicio.listarParaTurnos(req.user, req.query))
);
router.get('/:id', requireRole(ADMIN, SECRETARIA, PROFESIONAL), responder((req) => servicio.obtener(req.user, req.params.id)));

// Registrar (ficha + usuario): solo administrador.
router.post('/', requireRole(ADMIN), responder((req) => servicio.crear(req.user, req.body ?? {}), 201));

// Modificar: admin y secretaria; el profesional, solo sus datos de contacto.
router.put(
  '/:id',
  requireRole(ADMIN, SECRETARIA, PROFESIONAL),
  responder((req) => servicio.actualizar(req.user, req.params.id, req.body ?? {}))
);

// Inhabilitar o reactivar: solo administrador.
router.put('/:id/estado', requireRole(ADMIN), responder((req) => servicio.cambiarEstado(req.user, req.params.id, req.body ?? {})));

module.exports = router;
