const express = require('express');
const rateLimit = require('express-rate-limit');
const usuarioService = require('../services/usuario.service');
const recuperacion = require('../services/recuperacion.service');
const { requireAuthPermitiendoCambioPassword } = require('../middlewares/auth');
const { responder } = require('./helpers');
const { AppError } = require('../utils/errors');

const router = express.Router();
const COOKIE = 'turnify.sid';

// HU29 criterio 5: 10 intentos fallidos por IP cada 15 minutos.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT || 10),
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Probá de nuevo en unos minutos', code: 'DEMASIADOS_INTENTOS' },
});

const recuperacionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiados pedidos. Probá de nuevo en unos minutos' },
});

const regenerar = (req) => new Promise((ok, mal) => req.session.regenerate((e) => (e ? mal(e) : ok())));
const guardar = (req) => new Promise((ok, mal) => req.session.save((e) => (e ? mal(e) : ok())));

router.post(
  '/login',
  loginLimiter,
  responder(async (req) => {
    const { identificador, password } = req.body ?? {};
    if (!String(identificador ?? '').trim() || !password) {
      throw AppError.badRequest('Completá usuario y contraseña', {
        campos: {
          ...(String(identificador ?? '').trim() ? {} : { identificador: 'Campo obligatorio' }),
          ...(password ? {} : { password: 'Campo obligatorio' }),
        },
      });
    }
    const sesion = await usuarioService.autenticar(identificador, password);
    // Nuevo ID de sesion al autenticar: evita fijacion de sesion.
    await regenerar(req);
    req.session.user = sesion;
    await guardar(req);
    return usuarioService.datosSesion(sesion.id);
  })
);

router.post('/logout', (req, res) => {
  if (!req.session) return res.json({ mensaje: 'Sesión cerrada' });
  req.session.destroy(() => {
    res.clearCookie(COOKIE);
    res.json({ mensaje: 'Sesión cerrada' });
  });
});

router.get(
  '/me',
  requireAuthPermitiendoCambioPassword,
  responder((req) => usuarioService.datosSesion(req.user.id))
);

router.get(
  '/perfil',
  requireAuthPermitiendoCambioPassword,
  responder((req) => usuarioService.perfil(req.user.id))
);

router.put(
  '/password',
  requireAuthPermitiendoCambioPassword,
  responder(async (req) => {
    const version = await usuarioService.cambiarPasswordPropia(req.user.id, req.body ?? {});
    // La sesion actual sigue valida; las demas se cierran (HU31 criterio 5).
    req.session.user.sesion_version = version;
    await guardar(req);
    return { mensaje: 'Contraseña actualizada' };
  })
);

// Recuperacion por email (HU49): endpoints publicos.
router.post(
  '/recuperar',
  recuperacionLimiter,
  responder((req) => recuperacion.solicitar(req.body?.email))
);

router.get(
  '/recuperar/:token',
  responder(async (req) => ({ valido: await recuperacion.validarToken(req.params.token) }))
);

router.post(
  '/restablecer',
  recuperacionLimiter,
  responder((req) => recuperacion.restablecer(req.body ?? {}))
);

module.exports = router;
module.exports.COOKIE = COOKIE;
