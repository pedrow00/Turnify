const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { request, getApp, resetDb, login, PASSWORD } = require('./helpers');

describe('Autenticación y sesión (HU29, HU30, HU31, HU35, HU49)', () => {
  before(resetDb);
  after(() => require('../src/config/db').end());

  it('inicia sesión con email, nombre de usuario o CUIL', async () => {
    for (const identificador of ['admin@turnify.test', 'ana.gomez', '27-38111222-0']) {
      const res = await request(getApp()).post('/api/auth/login').send({ identificador, password: PASSWORD });
      assert.equal(res.status, 200, identificador);
      assert.equal(res.body.rol, 'admin');
      assert.equal(res.body.password_hash, undefined);
    }
  });

  it('no revela cuál dato falló', async () => {
    const a = await request(getApp()).post('/api/auth/login').send({ identificador: 'ana.gomez', password: 'mala1234' });
    const b = await request(getApp()).post('/api/auth/login').send({ identificador: 'no.existe', password: 'mala1234' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error, 'Usuario o contraseña incorrectos');
    assert.equal(b.body.error, a.body.error);
  });

  it('un usuario desactivado no puede entrar', async () => {
    const res = await request(getApp()).post('/api/auth/login').send({ identificador: 'rocio.paz', password: PASSWORD });
    assert.equal(res.status, 403);
    assert.match(res.body.error, /desactivada/);
  });

  it('exige completar ambos campos', async () => {
    const res = await request(getApp()).post('/api/auth/login').send({ identificador: '' });
    assert.equal(res.status, 400);
    assert.ok(res.body.campos.identificador);
  });

  it('cerrar sesión invalida la cookie', async () => {
    const agent = await login('carla.lopez');
    assert.equal((await agent.get('/api/auth/me')).status, 200);
    await agent.post('/api/auth/logout');
    assert.equal((await agent.get('/api/turnos')).status, 401);
  });

  it('todo endpoint salvo login exige sesión (RNF-01)', async () => {
    for (const ruta of ['/api/turnos', '/api/pacientes', '/api/profesionales', '/api/usuarios', '/api/dashboard/resumen']) {
      assert.equal((await request(getApp()).get(ruta)).status, 401, ruta);
    }
  });

  it('cambiar la contraseña valida requisitos y cierra las otras sesiones', async () => {
    const sesionA = await login('lucia.mendez');
    const sesionB = await login('lucia.mendez');

    let res = await sesionA.put('/api/auth/password').send({ password_actual: 'incorrecta1', password_nueva: 'NuevaClave1', password_repetir: 'NuevaClave1' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'La contraseña actual no es correcta');

    res = await sesionA.put('/api/auth/password').send({ password_actual: PASSWORD, password_nueva: 'corta', password_repetir: 'corta' });
    assert.equal(res.status, 400);

    res = await sesionA.put('/api/auth/password').send({ password_actual: PASSWORD, password_nueva: 'NuevaClave1', password_repetir: 'OtraClave1' });
    assert.equal(res.body.error, 'Las contraseñas no coinciden');

    res = await sesionA.put('/api/auth/password').send({ password_actual: PASSWORD, password_nueva: 'NuevaClave1', password_repetir: 'NuevaClave1' });
    assert.equal(res.status, 200);
    assert.equal((await sesionA.get('/api/auth/me')).status, 200, 'la sesión actual sigue');
    const otra = await sesionB.get('/api/auth/me');
    assert.equal(otra.status, 401, 'la otra sesión se cierra');
    assert.equal(otra.body.code, 'SESION_EXPIRADA');
  });

  it('la contraseña temporal obliga a cambiarla antes de usar el sistema (HU35)', async () => {
    const admin = await login('ana.gomez');
    const usuarios = await admin.get('/api/usuarios').query({ q: 'lucia.mendez' });
    const id = usuarios.body[0].id;
    assert.equal((await admin.put(`/api/usuarios/${id}/password`).send({ password: 'Temporal123' })).status, 200);

    const lucia = await login('lucia.mendez', 'Temporal123');
    const bloqueado = await lucia.get('/api/turnos');
    assert.equal(bloqueado.status, 403);
    assert.equal(bloqueado.body.code, 'DEBE_CAMBIAR_PASSWORD');
    const cambio = await lucia
      .put('/api/auth/password')
      .send({ password_actual: 'Temporal123', password_nueva: 'Definitiva9', password_repetir: 'Definitiva9' });
    assert.equal(cambio.status, 200);
    assert.equal((await lucia.get('/api/turnos')).status, 200);
  });

  it('recupera la contraseña por email con un enlace de un solo uso (HU49)', async () => {
    const { enviados } = require('../src/utils/mailer');
    const anon = request(getApp());

    const noExiste = await anon.post('/api/auth/recuperar').send({ email: 'nadie@turnify.test' });
    const existe = await anon.post('/api/auth/recuperar').send({ email: 'secretaria@turnify.test' });
    assert.equal(noExiste.body.mensaje, existe.body.mensaje, 'misma respuesta exista o no');
    assert.equal(enviados.length, 1, 'solo se envía a cuentas existentes');
    assert.equal(enviados[0].asunto, 'Turnify: restablecer contraseña');

    const token = enviados[0].texto.match(/token=([a-f0-9]{64})/)[1];
    assert.equal((await anon.get(`/api/auth/recuperar/${token}`)).body.valido, true);

    const ok = await anon
      .post('/api/auth/restablecer')
      .send({ token, password_nueva: 'Recuperada1', password_repetir: 'Recuperada1' });
    assert.equal(ok.status, 200);
    const reuso = await anon
      .post('/api/auth/restablecer')
      .send({ token, password_nueva: 'OtraVez123', password_repetir: 'OtraVez123' });
    assert.equal(reuso.status, 400, 'el enlace sirve una sola vez');
    await login('carla.lopez', 'Recuperada1');

    const db = require('../src/config/db');
    const guardado = await db.query('SELECT token_hash FROM password_resets ORDER BY id DESC LIMIT 1');
    assert.notEqual(guardado.rows[0].token_hash, token, 'el token se guarda hasheado');
  });
});
