#!/usr/bin/env node
/**
 * Crea un administrador o secretaria, o recupera el acceso de uno existente.
 *
 * Crear (todos los datos son obligatorios):
 *   npm run user:create -- --email admin@clinica.com --password Clave1234 --rol admin \
 *     --nombre Ana --apellido Gomez --usuario ana.gomez --cuil 27-38111222-0
 *
 * Recuperar acceso (si el email ya existe): cambia la contrasena y el rol, y
 * reactiva la cuenta. Solo hacen falta --email, --password y --rol.
 */
const path = require('path');
const { Client } = require('pg');
const bcrypt = require('bcrypt');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { getClientConfig } = require('../src/config/dbConfig');
const v = require('../src/utils/validators');

const ROLES = ['admin', 'secretaria'];

const parseArgs = (argv) => {
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const [clave, valor] = argv[i].slice(2).split('=');
    if (valor !== undefined) parsed[clave] = valor;
    else {
      parsed[clave] = argv[i + 1];
      i += 1;
    }
  }
  return parsed;
};

const usage = (mensaje) => {
  if (mensaje) console.error(`\nError: ${mensaje}`);
  console.error(
    '\nUso:\n  npm run user:create -- --email <email> --password <clave> --rol <admin|secretaria>\n' +
      '       [--nombre <nombre> --apellido <apellido> --usuario <usuario> --cuil <cuil>]\n\n' +
      'Los datos entre corchetes son obligatorios solo para crear un usuario nuevo.\n'
  );
  process.exit(1);
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = v.email(args.email);
  const rol = String(args.rol || '').toLowerCase();
  if (!email) usage('email inválido');
  const problema = v.problemaPassword(args.password);
  if (problema) usage(problema);
  if (!ROLES.includes(rol)) usage(`rol inválido: "${rol}" (admin o secretaria)`);

  const client = new Client(getClientConfig());
  await client.connect();
  try {
    const rolId = (await client.query('SELECT id FROM roles WHERE nombre = $1', [rol])).rows[0]?.id;
    if (!rolId) usage('la base no tiene roles: corré npm run db:setup');
    const hash = await bcrypt.hash(args.password, 10);
    const existente = await client.query('SELECT id FROM usuarios WHERE lower(email) = $1', [email]);

    if (existente.rowCount) {
      await client.query(
        `UPDATE usuarios SET password_hash = $1, rol_id = $2, profesional_id = NULL, activo = true, fecha_baja = NULL,
                debe_cambiar_password = false, sesion_version = sesion_version + 1, fecha_modificacion = now()
          WHERE id = $3`,
        [hash, rolId, existente.rows[0].id]
      );
      console.log(`Acceso recuperado: ${email} (rol: ${rol})`);
      return;
    }

    const datos = {
      nombre: v.nombrePersona(args.nombre),
      apellido: v.nombrePersona(args.apellido),
      usuario: v.nombreUsuario(args.usuario),
      cuil: v.cuil(args.cuil),
    };
    for (const [campo, valor] of Object.entries(datos)) {
      if (!valor) usage(`--${campo} falta o no es válido`);
    }
    await client.query(
      `INSERT INTO usuarios (email, password_hash, rol_id, nombre, apellido, nombre_usuario, cuil)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [email, hash, rolId, datos.nombre, datos.apellido, datos.usuario, datos.cuil]
    );
    console.log(`Usuario creado: ${email} (rol: ${rol})`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`\nError: ${error.message}`);
  process.exit(1);
});
