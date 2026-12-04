const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { resetDb, login, DEMO } = require('./helpers');

after(() => require('../src/config/db').end());

/**
 * RNF-02: una prueba por fila de la matriz de permisos y por rol. Se verifica
 * el codigo HTTP; las reglas de "solo los propios" se prueban aparte.
 */
describe('Matriz de permisos (HU32, RNF-02)', () => {
  const sesiones = {};

  before(async () => {
    resetDb();
    sesiones.admin = await login(DEMO.usuarios.admin);
    sesiones.secretaria = await login(DEMO.usuarios.secretaria);
    sesiones.profesional = await login(DEMO.usuarios.juan);
  });
  // [descripcion, metodo, ruta, cuerpo, { admin, secretaria, profesional }]
  // Los codigos "permitidos" pueden ser 2xx o 4xx de validacion: lo que
  // importa es que no sea 403.
  const PERMITIDO = 'permitido';
  const casos = [
    ['Gestionar usuarios', 'get', '/api/usuarios', null, { admin: 200, secretaria: 403, profesional: 403 }],
    ['Crear usuario', 'post', '/api/usuarios', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Registrar profesional', 'post', '/api/profesionales', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Inhabilitar profesional', 'put', '/api/profesionales/2/estado', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Consultar profesionales', 'get', '/api/profesionales', null, { admin: 200, secretaria: 200, profesional: 200 }],
    ['Crear especialidad', 'post', '/api/especialidades', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Consultar especialidades', 'get', '/api/especialidades', null, { admin: 200, secretaria: 200, profesional: 200 }],
    ['Crear consultorio', 'post', '/api/consultorios', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Baja de consultorio', 'put', '/api/consultorios/6/estado', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Consultar consultorios', 'get', '/api/consultorios', null, { admin: 200, secretaria: 200, profesional: 200 }],
    ['Registrar paciente', 'post', '/api/pacientes', {}, { admin: PERMITIDO, secretaria: PERMITIDO, profesional: PERMITIDO }],
    ['Baja de paciente', 'put', '/api/pacientes/1/estado', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Gestionar feriados', 'post', '/api/feriados', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Ver feriados', 'get', '/api/feriados', null, { admin: 200, secretaria: 200, profesional: 200 }],
    ['Crear obra social', 'post', '/api/obras-sociales', {}, { admin: PERMITIDO, secretaria: 403, profesional: 403 }],
    ['Ver turnos', 'get', '/api/turnos', null, { admin: 200, secretaria: 200, profesional: 200 }],
    ['Reportes', 'get', '/api/dashboard/reportes', null, { admin: 200, secretaria: 403, profesional: 403 }],
    ['Horarios', 'get', '/api/horarios?profesional_id=1', null, { admin: 200, secretaria: 200, profesional: 200 }],
  ];

  for (const [nombre, metodo, ruta, cuerpo, esperado] of casos) {
    for (const rol of ['admin', 'secretaria', 'profesional']) {
      it(`${nombre} · ${rol}`, async () => {
        let req = sesiones[rol][metodo](ruta);
        if (cuerpo) req = req.send(cuerpo);
        const res = await req;
        if (esperado[rol] === PERMITIDO) {
          assert.notEqual(res.status, 403, `${rol} debería poder: ${JSON.stringify(res.body)}`);
          assert.notEqual(res.status, 401);
        } else {
          assert.equal(res.status, esperado[rol], JSON.stringify(res.body));
        }
      });
    }
  }

  it('no existe DELETE de turnos: solo se cancelan (HU22 criterio 5)', async () => {
    const res = await sesiones.admin.delete('/api/turnos/1');
    assert.equal(res.status, 404);
  });
});

describe('Alcance del profesional: solo lo propio (HU32 criterios 4 a 6)', () => {
  let juan;
  let admin;

  before(async () => {
    juan = await login(DEMO.usuarios.juan);
    admin = await login(DEMO.usuarios.admin);
  });

  it('ve solo sus turnos aunque pida los de otro profesional', async () => {
    const res = await juan.get('/api/turnos').query({ profesional_id: DEMO.profesionales.laura, todos: 'true' });
    assert.equal(res.status, 200);
    assert.ok(res.body.items.length > 0);
    assert.ok(res.body.items.every((t) => t.profesional_id === DEMO.profesionales.juan));
  });

  it('un turno ajeno pedido por ID responde 404', async () => {
    const ajeno = await admin.get('/api/turnos').query({ profesional_id: DEMO.profesionales.laura });
    const res = await juan.get(`/api/turnos/${ajeno.body.items[0].id}`);
    assert.equal(res.status, 404);
  });

  it('ve solo su ficha, sus especialidades y sus consultorios', async () => {
    const profesionales = await juan.get('/api/profesionales');
    assert.deepEqual(profesionales.body.map((p) => p.id), [DEMO.profesionales.juan]);
    assert.equal((await juan.get(`/api/profesionales/${DEMO.profesionales.laura}`)).status, 404);

    const especialidades = await juan.get('/api/especialidades');
    assert.deepEqual(especialidades.body.map((e) => e.nombre).sort(), ['Cardiología', 'Clínica Médica']);

    const consultorios = await juan.get('/api/consultorios');
    assert.deepEqual(consultorios.body.map((c) => c.numero).sort(), ['101', '102']);
  });

  it('busca pacientes con datos mínimos y solo abre la ficha de los suyos (RNF-09)', async () => {
    const lista = await juan.get('/api/pacientes');
    assert.equal(lista.body.vista_limitada, true);
    const primero = lista.body.items[0];
    assert.deepEqual(Object.keys(primero).sort(), ['activo', 'apellido', 'dni', 'es_mio', 'id', 'nombre']);

    const ajeno = lista.body.items.find((p) => !p.es_mio);
    if (ajeno) assert.equal((await juan.get(`/api/pacientes/${ajeno.id}`)).status, 404);
    const propio = lista.body.items.find((p) => p.es_mio);
    assert.equal((await juan.get(`/api/pacientes/${propio.id}`)).status, 200);
  });

  it('solo puede editar sus datos de contacto', async () => {
    const res = await juan
      .put(`/api/profesionales/${DEMO.profesionales.juan}`)
      .send({ telefono: '3511234567', nombre: 'Otro', duracion_turno: 20 });
    assert.equal(res.status, 200);
    assert.equal(res.body.telefono, '3511234567');
    assert.equal(res.body.nombre, 'Juan', 'el nombre no cambia');
    assert.equal(res.body.duracion_turno, 20);
  });

  it('carga horarios solo en su agenda', async () => {
    const res = await juan.post('/api/horarios').send({
      profesional_id: DEMO.profesionales.laura,
      dia_semana: 2,
      hora_inicio: '14:00',
      hora_fin: '16:00',
      consultorio_id: 1,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.horario.profesional_id, DEMO.profesionales.juan, 'se ignora el profesional pedido');
  });
});
