const express = require('express');
const servicio = require('../services/paciente.service');
const { requireAuth, requireRole, ROLES } = require('../middlewares/auth');
const { responder } = require('./helpers');

const { ADMIN, SECRETARIA, PROFESIONAL } = ROLES;
const router = express.Router();
router.use(requireAuth);

// Registrar, consultar y modificar: los tres roles (el servicio limita al profesional).
router.get('/', requireRole(ADMIN, SECRETARIA, PROFESIONAL), responder((req) => servicio.listar(req.user, req.query)));
router.get('/:id', requireRole(ADMIN, SECRETARIA, PROFESIONAL), responder((req) => servicio.obtener(req.user, req.params.id)));
router.get(
  '/:id/turnos',
  requireRole(ADMIN, SECRETARIA, PROFESIONAL),
  responder((req) => servicio.historialTurnos(req.user, req.params.id, req.query))
);
router.post('/', requireRole(ADMIN, SECRETARIA, PROFESIONAL), responder((req) => servicio.crear(req.user, req.body ?? {}), 201));
router.put('/:id', requireRole(ADMIN, SECRETARIA, PROFESIONAL), responder((req) => servicio.actualizar(req.user, req.params.id, req.body ?? {})));

// Dar de baja o reactivar: solo administrador.
router.put('/:id/estado', requireRole(ADMIN), responder((req) => servicio.cambiarEstado(req.user, req.params.id, req.body ?? {})));

module.exports = router;
