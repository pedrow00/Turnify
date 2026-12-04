const nodemailer = require('nodemailer');
const { logger } = require('./logger');

/**
 * Envio de emails por SMTP (RNF-10). Pensado para una cuenta Gmail de la
 * clinica con contrasena de aplicacion:
 *
 *   SMTP_HOST=smtp.gmail.com  SMTP_PORT=465
 *   SMTP_USER=turnos.clinica@gmail.com  SMTP_PASS=<contrasena de aplicacion>
 *
 * Si SMTP_USER/SMTP_PASS no estan definidas (desarrollo), el email no se
 * envia: se escribe en la consola del servidor para poder probar el flujo.
 */
let transporter = null;

const smtpConfigurado = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

// En pruebas automaticas se guarda el ultimo email para poder leer el enlace.
const enviados = [];

const enviarEmail = async ({ para, asunto, texto, html }) => {
  if (process.env.NODE_ENV === 'test') {
    enviados.push({ para, asunto, texto });
    return { simulado: true };
  }
  if (!smtpConfigurado()) {
    // Solo en desarrollo, para poder probar el flujo sin una cuenta SMTP.
    console.log(`\n[email simulado] Para: ${para}\nAsunto: ${asunto}\n${texto}\n`);
    return { simulado: true };
  }

  try {
    await getTransporter().sendMail({
      from: process.env.SMTP_FROM || `"Turnify" <${process.env.SMTP_USER}>`,
      to: para,
      subject: asunto,
      text: texto,
      html,
    });
    return { simulado: false };
  } catch (error) {
    // RNF-10: se registra el error y el usuario ve un mensaje generico.
    logger.error('No se pudo enviar el email', { message: error.message, code: error.code });
    return { error: true };
  }
};

module.exports = { enviarEmail, smtpConfigurado, enviados };
