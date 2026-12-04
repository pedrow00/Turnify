const express = require('express');
const usuarioService = require('../services/usuario.service');
const { requireAuth, requireRole, ROLES } = require('../middlewares/auth');
const { responder } = require('./helpers');

// Gestion de usuarios: exclusiva del administrador (matriz de permisos).
const router = express.Router();
router.use(requireAuth, requireRole(ROLES.ADMIN));

router.get('/', responder((req) => usuarioService.listar(req.query)));
router.get('/roles', responder(() => usuarioService.listarRoles()));
router.get('/fichas-disponibles', responder(() => usuarioService.fichasSinUsuario()));
router.get('/:id', responder((req) => usuarioService.obtener(req.params.id)));
router.post('/', responder((req) => usuarioService.crear(req.body ?? {}, req.user.id), 201));
router.put('/:id', responder((req) => usuarioService.actualizarDatos(req.params.id, req.body ?? {}, req.user.id)));
router.put('/:id/rol', responder((req) => usuarioService.cambiarRol(req.params.id, req.body ?? {}, req.user.id)));
router.put(
  '/:id/password',
  responder((req) => usuarioService.asignarPasswordTemporal(req.params.id, req.body ?? {}, req.user.id))
);
router.put('/:id/estado', responder((req) => usuarioService.cambiarEstado(req.params.id, req.body ?? {}, req.user.id)));

module.exports = router;
