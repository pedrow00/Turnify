/**
 * Utilidades comunes de las pruebas. Las pruebas corren contra una base
 * aparte (TEST_DB_NAME, por defecto turnify_test) que se recrea con el seed
 * demo al inicio de cada archivo. Nunca tocan la base de desarrollo.
 */
const path = require('path');
const { execFileSync } = require('child_process');

process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'turnify_test';
delete process.env.DATABASE_URL;
process.env.LOGIN_RATE_LIMIT = '1000';

const request = require('supertest');

const PASSWORD = 'Turnify2026!';

const resetDb = () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'db-setup.js'), '--reset', '--yes', '--silencioso'], {
    env: process.env,
    stdio: 'inherit',
  });
};

let app;
const getApp = () => {
  if (!app) app = require('../src/app');
  return app;
};

const login = async (usuario, password = PASSWORD) => {
  const agent = request.agent(getApp());
  const res = await agent.post('/api/auth/login').send({ identificador: usuario, password });
  if (res.status !== 200) throw new Error(`No se pudo iniciar sesión como ${usuario}: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
};

const sumarDias = (fecha, dias) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

const hoy = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());

/** Busca el primer bloque libre de un profesional a partir de manana. */
const buscarBloqueLibre = async (agent, profesionalId, especialidadId, { desdeDias = 1, saltear = 0 } = {}) => {
  let salteados = 0;
  for (let i = desdeDias; i < desdeDias + 45; i += 1) {
    const fecha = sumarDias(hoy(), i);
    const res = await agent
      .get('/api/agenda/disponibilidad')
      .query({ profesional_id: profesionalId, fecha, especialidad_id: especialidadId });
    for (const bloque of res.body.bloques ?? []) {
      if (bloque.estado !== 'libre') continue;
      if (salteados < saltear) {
        salteados += 1;
        continue;
      }
      return { fecha, hora_inicio: bloque.hora_inicio, hora_fin: bloque.hora_fin, consultorio: bloque.consultorio };
    }
  }
  throw new Error(`No hay bloques libres para el profesional ${profesionalId}`);
};

/** Ids de la base demo (ver db/seed.sql). */
const DEMO = {
  profesionales: { juan: 1, laura: 2, martin: 3, sofia: 4 },
  especialidades: { clinica: 1, cardiologia: 2, pediatria: 3, traumatologia: 4, dermatologia: 5 },
  usuarios: { admin: 'ana.gomez', secretaria: 'carla.lopez', juan: 'juan.puguita', laura: 'laura.benitez' },
};

module.exports = { request, getApp, resetDb, login, buscarBloqueLibre, sumarDias, hoy, DEMO, PASSWORD };
