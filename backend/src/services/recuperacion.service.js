const crypto = require('crypto');
const pool = require('../config/db');
const { withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const v = require('../utils/validators');
const { enviarEmail } = require('../utils/mailer');
const usuarioService = require('./usuario.service');

/**
 * Recuperacion de contrasena por email (HU49).
 *
 * - El token viaja solo en el enlace; en la base se guarda su SHA-256.
 * - Vence a los 30 minutos, sirve una sola vez y pedir uno nuevo invalida
 *   los anteriores.
 * - La respuesta es siempre la misma, exista o no la cuenta.
 * - Maximo 3 pedidos por usuario cada 15 minutos.
 */
const VIGENCIA_MINUTOS = 30;
const MAX_PEDIDOS = 3;
const VENTANA_MINUTOS = 15;

const MENSAJE_GENERICO =
  'Si el email está registrado, te enviamos un enlace para restablecer tu contraseña';

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const urlApp = () => (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');

const solicitar = async (emailIngresado) => {
  const email = v.email(emailIngresado);
  if (!email) {
    throw AppError.badRequest('Ingresá un email válido', { campos: { email: 'Ingresá un email válido' } });
  }

  const result = await pool.query(
    'SELECT id, nombre, activo FROM usuarios WHERE lower(email) = $1',
    [email]
  );
  const usuario = result.rows[0];
  if (!usuario || !usuario.activo) return { mensaje: MENSAJE_GENERICO };

  const recientes = await pool.query(
    `SELECT count(*) AS total FROM password_resets
      WHERE usuario_id = $1 AND fecha_creacion > now() - make_interval(mins => $2)`,
    [usuario.id, VENTANA_MINUTOS]
  );
  if (recientes.rows[0].total >= MAX_PEDIDOS) return { mensaje: MENSAJE_GENERICO };

  const token = crypto.randomBytes(32).toString('hex');
  await withTransaction(async (client) => {
    await client.query(
      'UPDATE password_resets SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL',
      [usuario.id]
    );
    await client.query(
      `INSERT INTO password_resets (usuario_id, token_hash, expira_en)
       VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [usuario.id, hashToken(token), VIGENCIA_MINUTOS]
    );
  });

  const enlace = `${urlApp()}/restablecer-password?token=${token}`;
  await enviarEmail({
    para: email,
    asunto: 'Turnify: restablecer contraseña',
    texto:
      `Hola ${usuario.nombre}:\n\n` +
      'Recibimos un pedido para restablecer tu contraseña de Turnify.\n' +
      `Para crear una nueva, abrí este enlace (vence en ${VIGENCIA_MINUTOS} minutos):\n\n${enlace}\n\n` +
      'Si no fuiste vos, ignorá este correo: tu contraseña no cambia.',
    html:
      `<p>Hola ${usuario.nombre}:</p>` +
      '<p>Recibimos un pedido para restablecer tu contraseña de <strong>Turnify</strong>.</p>' +
      `<p><a href="${enlace}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;` +
      'border-radius:8px;text-decoration:none">Crear nueva contraseña</a></p>' +
      `<p>El enlace vence en ${VIGENCIA_MINUTOS} minutos y sirve una sola vez.</p>` +
      '<p style="color:#64748b">Si no fuiste vos, ignorá este correo: tu contraseña no cambia.</p>',
  });

  return { mensaje: MENSAJE_GENERICO };
};

const buscarTokenValido = async (client, token) => {
  if (!/^[a-f0-9]{64}$/.test(String(token ?? ''))) return null;
  const result = await client.query(
    `SELECT pr.id, pr.usuario_id
       FROM password_resets pr JOIN usuarios u ON u.id = pr.usuario_id
      WHERE pr.token_hash = $1 AND pr.usado_en IS NULL AND pr.expira_en > now() AND u.activo`,
    [hashToken(token)]
  );
  return result.rows[0] ?? null;
};

const validarToken = async (token) => Boolean(await buscarTokenValido(pool, token));

const restablecer = async ({ token, password_nueva, password_repetir }) => {
  usuarioService.validarNuevaPassword(password_nueva, password_repetir);

  await withTransaction(async (client) => {
    const registro = await buscarTokenValido(client, token);
    if (!registro) {
      throw AppError.badRequest('El enlace no es válido o venció. Pedí uno nuevo', {
        code: 'TOKEN_INVALIDO',
      });
    }
    await client.query('UPDATE password_resets SET usado_en = now() WHERE id = $1', [registro.id]);
    await client.query(
      `UPDATE usuarios SET password_hash = $1, debe_cambiar_password = false,
              sesion_version = sesion_version + 1, fecha_modificacion = now()
        WHERE id = $2`,
      [await usuarioService.hashPassword(password_nueva), registro.usuario_id]
    );
  });

  return { mensaje: 'Contraseña actualizada. Ya podés iniciar sesión' };
};

module.exports = { solicitar, validarToken, restablecer, hashToken, MENSAJE_GENERICO };
