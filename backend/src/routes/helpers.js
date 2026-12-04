/**
 * Envuelve un servicio como handler de Express. Express 5 ya propaga los
 * errores de funciones async al manejador global, asi que solo hace falta
 * elegir el codigo de respuesta.
 *
 *   router.post('/', responder((req) => servicio.crear(req.user, req.body), 201));
 */
const responder = (fn, status = 200) => async (req, res) => {
  const resultado = await fn(req, res);
  if (res.headersSent) return;
  res.status(status).json(resultado ?? {});
};

module.exports = { responder };
