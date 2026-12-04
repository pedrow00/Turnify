#!/usr/bin/env node
/**
 * Inicializa la base de datos de Turnify.
 *
 *   npm run db:setup     crea la base (si no existe), las tablas y los datos
 *                        demo. Si la base ya tiene tablas, no hace nada.
 *   npm run db:reset     lo mismo, pero borrando antes el schema public.
 *
 * Opciones:
 *   --reset --yes        recrear desde cero (lo que hace db:reset)
 *   --sin-demo           solo estructura y catalogos minimos (roles), sin datos demo
 *
 * La base a usar sale de DB_NAME o DATABASE_URL (ver .env).
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const bcrypt = require('bcrypt');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { getClientConfig } = require('../src/config/dbConfig');

const args = process.argv.slice(2);
const shouldReset = args.includes('--reset');
const resetConfirmed = args.includes('--yes') || args.includes('-y');
const sinDemo = args.includes('--sin-demo');
const silencioso = args.includes('--silencioso');

const DB_NAME = process.env.DB_NAME || 'turnify';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Turnify2026!';
const DB_DIR = path.join(__dirname, '..', 'db');

const log = (mensaje) => {
  if (!silencioso) console.log(mensaje);
};

/** Crea la base si no existe (salvo con DATABASE_URL: la crea el proveedor). */
async function asegurarBase() {
  if (process.env.DATABASE_URL) return;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(DB_NAME)) throw new Error(`Nombre de base inválido: "${DB_NAME}"`);

  const admin = new Client(getClientConfig('postgres'));
  try {
    await admin.connect();
    const existe = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
    if (existe.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${DB_NAME}"`);
      log(`Base "${DB_NAME}" creada.`);
    }
  } catch (error) {
    log(`No se pudo verificar ni crear la base (${error.message}). Se intenta conectar directamente.`);
  } finally {
    await admin.end().catch(() => {});
  }
}

const contarTablas = async (client) =>
  (
    await client.query(
      `SELECT count(*)::int AS total FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    )
  ).rows[0].total;

const aplicar = async (client, archivo) => client.query(fs.readFileSync(path.join(DB_DIR, archivo), 'utf8'));

async function main() {
  await asegurarBase();
  const client = new Client(getClientConfig());
  await client.connect();

  try {
    const tablas = await contarTablas(client);
    if (tablas > 0) {
      if (!shouldReset) {
        log(`La base ya tiene ${tablas} tablas: no se hace nada.\nPara recrearla desde cero: npm run db:reset`);
        return;
      }
      if (!resetConfirmed) {
        console.error('ERROR: --reset borra todos los datos. Agregá --yes (o usá npm run db:reset).');
        process.exitCode = 1;
        return;
      }
      log('Borrando el schema public...');
      await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    }

    log('Aplicando schema.sql...');
    await aplicar(client, 'schema.sql');

    if (sinDemo) {
      await client.query(
        `INSERT INTO roles (id, nombre, etiqueta) VALUES
           (1, 'admin', 'Administrador'), (2, 'secretaria', 'Secretaria'), (3, 'profesional', 'Profesional')`
      );
      log('Estructura creada sin datos demo. Creá el primer admin con: npm run user:create');
      return;
    }

    log('Cargando seed.sql...');
    await aplicar(client, 'seed.sql');

    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    await client.query("UPDATE usuarios SET password_hash = $1 WHERE password_hash = 'pendiente'", [hash]);

    const usuarios = await client.query(
      `SELECT u.nombre_usuario, u.email, r.etiqueta AS rol, u.activo
         FROM usuarios u JOIN roles r ON r.id = u.rol_id ORDER BY r.id, u.id`
    );
    const turnos = await client.query('SELECT count(*)::int AS total FROM turnos');

    log('\n  Usuarios demo (contraseña para todos: ' + DEMO_PASSWORD + ')');
    log('  ' + '-'.repeat(68));
    for (const u of usuarios.rows) {
      log(`  ${u.rol.padEnd(14)} ${u.nombre_usuario.padEnd(18)} ${u.email}${u.activo ? '' : '  (inactivo)'}`);
    }
    log('  ' + '-'.repeat(68));
    log(`  ${turnos.rows[0].total} turnos de demostración generados.`);
    log('  Cambiá las contraseñas antes de exponer el sistema públicamente.\n');
    log(`Listo. ${await contarTablas(client)} tablas en la base "${DB_NAME}".`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('\nError inicializando la base:', error.message);
  if (error.where) console.error(error.where);
  process.exit(1);
});
