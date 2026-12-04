const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { resetDb, login, buscarBloqueLibre, sumarDias, hoy, DEMO } = require('./helpers');

after(() => require('../src/config/db').end());

const { juan, laura, martin } = DEMO.profesionales;
const { clinica, pediatria, traumatologia, cardiologia } = DEMO.especialidades;

/** Inserta un turno activo en el pasado, sin validar, para probar asistencia. */
const turnoPasadoActivo = async ({ dias = 1, hora = '22:00' } = {}) => {
  const db = require('../src/config/db');
  const r = await db.query(
    `INSERT INTO turnos (fecha, hora_inicio, hora_fin, paciente_id, profesional_id, consultorio_id, especialidad_id,
                         estado, motivo_consulta)
     VALUES (hoy_ar() - $1::int, $2::time, $2::time + interval '15 minutes', 3, $3, 1, $4, 'confirmado', 'Prueba')
     RETURNING id`,
    [dias, hora, juan, clinica]
  );
  return r.rows[0].id;
};

describe('Registrar turno (HU19, RN-06, RN-07, RN-09, RN-10)', () => {
  let secretaria;
  let profesional;

  before(async () => {
    resetDb();
    secretaria = await login(DEMO.usuarios.secretaria);
    profesional = await login(DEMO.usuarios.juan);
  });

  it('crea el turno en estado Pendiente, con la duración del profesional y consultorio automático', async () => {
    const bloque = await buscarBloqueLibre(secretaria, laura, pediatria);
    const res = await secretaria.post('/api/turnos').send({
      paciente_id: 5,
      especialidad_id: pediatria,
      profesional_id: laura,
      fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio,
      motivo_consulta: 'Control de crecimiento',
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.estado, 'pendiente');
    assert.equal(res.body.hora_fin, bloque.hora_fin, 'Laura atiende turnos de 20 minutos');
    assert.equal(res.body.consultorio.numero, '102');

    const detalle = await secretaria.get(`/api/turnos/${res.body.id}`);
    assert.equal(detalle.body.historial[0].accion, 'alta', 'RN-11: el alta queda en el historial');
    assert.equal(detalle.body.creado_por_nombre, 'Carla López');
  });

  it('un horario ocupado no se puede volver a dar', async () => {
    const bloque = await buscarBloqueLibre(secretaria, juan, clinica);
    const datos = { especialidad_id: clinica, profesional_id: juan, fecha: bloque.fecha, hora_inicio: bloque.hora_inicio, motivo_consulta: 'x' };
    assert.equal((await secretaria.post('/api/turnos').send({ ...datos, paciente_id: 6 })).status, 201);
    const otra = await secretaria.post('/api/turnos').send({ ...datos, paciente_id: 7 });
    assert.equal(otra.status, 409);
    assert.equal(otra.body.error, 'Ese horario acaba de ocuparse. Elegí otro');
  });

  it('el paciente no puede tener dos turnos superpuestos', async () => {
    // Laura (Pediatría) y Juan (Clínica) atienden en paralelo algunos dias: se
    // busca un bloque de Laura y se intenta dar el mismo horario con Juan.
    const db = require('../src/config/db');
    const bloque = await buscarBloqueLibre(secretaria, laura, pediatria, { saltear: 3 });
    await secretaria.post('/api/turnos').send({
      paciente_id: 8, especialidad_id: pediatria, profesional_id: laura, fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio, motivo_consulta: 'Control',
    });
    // Se agrega a Juan una franja ese dia y a esa hora para poder intentarlo.
    const dia = new Date(`${bloque.fecha}T12:00:00Z`).getUTCDay() || 7;
    await db.query(
      `INSERT INTO horarios_profesionales (profesional_id, consultorio_id, dia_semana, hora_inicio, hora_fin)
       VALUES ($1, 1, $2, $3::time, $3::time + interval '1 hour')`,
      [juan, dia, bloque.hora_inicio]
    );
    const res = await secretaria.post('/api/turnos').send({
      paciente_id: 8, especialidad_id: clinica, profesional_id: juan, fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio, motivo_consulta: 'Consulta',
    });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /El paciente ya tiene un turno en ese horario con Laura Benítez/);
  });

  it('no permite turnos en el pasado, en feriados ni fuera del horario', async () => {
    const pasado = await secretaria.post('/api/turnos').send({
      paciente_id: 1, especialidad_id: clinica, profesional_id: juan, fecha: sumarDias(hoy(), -7),
      hora_inicio: '09:00', motivo_consulta: 'x',
    });
    assert.equal(pasado.status, 400);
    assert.equal(pasado.body.error, 'No se pueden dar turnos en el pasado');

    const db = require('../src/config/db');
    const feriado = sumarDias(hoy(), 20);
    await db.query("INSERT INTO feriados (fecha, descripcion) VALUES ($1, 'Feriado de prueba') ON CONFLICT DO NOTHING", [feriado]);
    const enFeriado = await secretaria.get('/api/agenda/disponibilidad').query({ profesional_id: juan, fecha: feriado });
    assert.equal(enFeriado.body.bloques.length, 0);
    assert.match(enFeriado.body.motivo, /^Feriado/);

    const bloque = await buscarBloqueLibre(secretaria, juan, clinica);
    const fuera = await secretaria.post('/api/turnos').send({
      paciente_id: 1, especialidad_id: clinica, profesional_id: juan, fecha: bloque.fecha,
      hora_inicio: '23:00', motivo_consulta: 'x',
    });
    assert.equal(fuera.status, 400);
    assert.match(fuera.body.error, /fuera de los horarios de atención/);
  });

  it('respeta la indisponibilidad del profesional', async () => {
    const res = await secretaria.get('/api/agenda/disponibilidad').query({ profesional_id: martin, fecha: sumarDias(hoy(), 9) });
    assert.equal(res.body.bloques.length, 0);
    assert.match(res.body.motivo, /Profesional no disponible: Congreso/);
  });

  it('el profesional no especialista no puede atender esa especialidad', async () => {
    const bloque = await buscarBloqueLibre(secretaria, martin, traumatologia);
    const res = await secretaria.post('/api/turnos').send({
      paciente_id: 1, especialidad_id: cardiologia, profesional_id: martin, fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio, motivo_consulta: 'x',
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /no atiende la especialidad/);
  });

  it('exige los datos obligatorios con el campo que falta', async () => {
    const res = await secretaria.post('/api/turnos').send({ paciente_id: 1 });
    assert.equal(res.status, 400);
    assert.ok(res.body.campos.motivo_consulta);
    assert.ok(res.body.campos.profesional_id);
  });

  it('el profesional solo da turnos en su agenda (HU19 criterio 8)', async () => {
    const bloque = await buscarBloqueLibre(secretaria, laura, pediatria, { saltear: 6 });
    const res = await profesional.post('/api/turnos').send({
      paciente_id: 1, especialidad_id: pediatria, profesional_id: laura, fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio, motivo_consulta: 'x',
    });
    assert.equal(res.status, 403);
  });

  it('dos pedidos simultáneos del mismo horario crean un solo turno (RNF-04)', async () => {
    const bloque = await buscarBloqueLibre(secretaria, juan, clinica, { desdeDias: 3 });
    const pacientes = [9, 10, 11, 12, 13];
    const respuestas = await Promise.all(
      pacientes.map((paciente_id) =>
        secretaria.post('/api/turnos').send({
          paciente_id, especialidad_id: clinica, profesional_id: juan, fecha: bloque.fecha,
          hora_inicio: bloque.hora_inicio, motivo_consulta: 'Concurrencia',
        })
      )
    );
    const creados = respuestas.filter((r) => r.status === 201);
    assert.equal(creados.length, 1, respuestas.map((r) => `${r.status} ${r.body.error ?? ''}`).join(' | '));
    assert.ok(respuestas.filter((r) => r.status !== 201).every((r) => r.status === 409));
  });
});

describe('Estados del turno (RN-08, HU21, HU22, HU42, HU43, HU44)', () => {
  let secretaria;
  let profesional;
  let turno;

  before(async () => {
    secretaria = await login(DEMO.usuarios.secretaria);
    profesional = await login(DEMO.usuarios.juan);
    const bloque = await buscarBloqueLibre(secretaria, juan, clinica, { desdeDias: 2 });
    const res = await secretaria.post('/api/turnos').send({
      paciente_id: 2, especialidad_id: clinica, profesional_id: juan, fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio, motivo_consulta: 'Control de presión',
    });
    turno = res.body;
  });

  it('confirma un turno pendiente y la opción desaparece después', async () => {
    const res = await secretaria.post(`/api/turnos/${turno.id}/confirmar`);
    assert.equal(res.status, 200);
    assert.equal(res.body.estado, 'confirmado');
    const otra = await secretaria.post(`/api/turnos/${turno.id}/confirmar`);
    assert.equal(otra.status, 400);
    const detalle = await secretaria.get(`/api/turnos/${turno.id}`);
    assert.equal(detalle.body.acciones.confirmar, false);
  });

  it('cambiar solo el motivo no revalida ni cambia el estado', async () => {
    const res = await secretaria.put(`/api/turnos/${turno.id}`).send({ motivo_consulta: 'Control de presión y análisis' });
    assert.equal(res.status, 200);
    assert.equal(res.body.estado, 'confirmado');
  });

  it('reprogramar vuelve a Pendiente y guarda valores anterior y nuevo (RN-11)', async () => {
    const destino = await buscarBloqueLibre(secretaria, juan, clinica, { desdeDias: 4 });
    const res = await secretaria.put(`/api/turnos/${turno.id}`).send({ fecha: destino.fecha, hora_inicio: destino.hora_inicio });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.estado, 'pendiente');
    assert.equal(res.body.fecha, destino.fecha);

    const detalle = await secretaria.get(`/api/turnos/${turno.id}`);
    const evento = detalle.body.historial.find((h) => h.accion === 'reprogramacion');
    assert.equal(evento.valor_anterior.fecha, turno.fecha);
    assert.equal(evento.valor_nuevo.fecha, destino.fecha);
    assert.equal(evento.usuario, 'Carla López');
  });

  it('el profesional no puede pasar su turno a otro profesional', async () => {
    const res = await profesional.put(`/api/turnos/${turno.id}`).send({ profesional_id: laura });
    assert.equal(res.status, 403);
  });

  it('cancelar exige motivo y quién lo pide, y libera el horario', async () => {
    const sinMotivo = await secretaria.post(`/api/turnos/${turno.id}/cancelar`).send({ solicitado_por: 'paciente' });
    assert.equal(sinMotivo.status, 400);
    assert.equal(sinMotivo.body.error, 'Indicá el motivo de la cancelación');

    const actual = (await secretaria.get(`/api/turnos/${turno.id}`)).body;
    const res = await secretaria
      .post(`/api/turnos/${turno.id}/cancelar`)
      .send({ motivo: 'Viaja por trabajo', solicitado_por: 'paciente' });
    assert.equal(res.status, 200);
    assert.equal(res.body.estado, 'cancelado');

    const agenda = await secretaria.get('/api/agenda/disponibilidad').query({ profesional_id: juan, fecha: actual.fecha });
    const bloque = agenda.body.bloques.find((b) => b.hora_inicio === actual.hora_inicio);
    assert.equal(bloque.estado, 'libre', 'el horario vuelve a estar disponible');

    const historial = (await secretaria.get(`/api/turnos/${turno.id}`)).body.historial;
    assert.match(historial[0].detalle, /Viaja por trabajo \(solicitado por: paciente\)/);
  });

  it('un turno cancelado no se reprograma ni se vuelve a cancelar', async () => {
    assert.equal((await secretaria.put(`/api/turnos/${turno.id}`).send({ motivo_consulta: 'otro' })).status, 400);
    assert.equal(
      (await secretaria.post(`/api/turnos/${turno.id}/cancelar`).send({ motivo: 'x', solicitado_por: 'clinica' })).status,
      400
    );
  });

  it('la asistencia se marca desde la hora de inicio, sin revalidar la fecha (HU43)', async () => {
    const futuro = await buscarBloqueLibre(secretaria, juan, clinica, { desdeDias: 5 });
    const nuevo = await secretaria.post('/api/turnos').send({
      paciente_id: 4, especialidad_id: clinica, profesional_id: juan, fecha: futuro.fecha,
      hora_inicio: futuro.hora_inicio, motivo_consulta: 'x',
    });
    const temprano = await profesional.post(`/api/turnos/${nuevo.body.id}/asistencia`).send({ estado: 'atendido' });
    assert.equal(temprano.status, 400);

    const pasadoId = await turnoPasadoActivo();
    const res = await profesional.post(`/api/turnos/${pasadoId}/asistencia`).send({ estado: 'atendido' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.estado, 'atendido');
  });

  it('administración corrige Atendido/Ausente dentro de 48 horas; el profesional no', async () => {
    const id = await turnoPasadoActivo({ hora: '21:00' });
    await profesional.post(`/api/turnos/${id}/asistencia`).send({ estado: 'atendido' });
    assert.equal((await profesional.post(`/api/turnos/${id}/asistencia`).send({ estado: 'ausente' })).status, 403);
    const res = await secretaria.post(`/api/turnos/${id}/asistencia`).send({ estado: 'ausente' });
    assert.equal(res.status, 200);
    assert.equal(res.body.estado, 'ausente');

    const viejo = await turnoPasadoActivo({ dias: 5, hora: '21:30' });
    await secretaria.post(`/api/turnos/${viejo}/asistencia`).send({ estado: 'atendido' });
    const tarde = await secretaria.post(`/api/turnos/${viejo}/asistencia`).send({ estado: 'ausente' });
    assert.equal(tarde.status, 400);
  });

  it('el listado filtra por estado y fechas pasadas, y pagina de a 50 (HU20)', async () => {
    const res = await secretaria.get('/api/turnos').query({ desde: sumarDias(hoy(), -21), hasta: hoy(), estado: 'atendido' });
    assert.equal(res.status, 200);
    assert.ok(res.body.total > 0);
    assert.ok(res.body.items.length <= 50);
    assert.ok(res.body.items.every((t) => t.estado === 'atendido'));
  });
});

describe('Bajas con turnos futuros (HU4, HU10, HU14, HU37)', () => {
  let admin;
  let secretaria;

  before(async () => {
    admin = await login(DEMO.usuarios.admin);
    secretaria = await login(DEMO.usuarios.secretaria);
  });

  it('dar de baja un consultorio con turnos futuros se bloquea con la lista', async () => {
    const res = await admin.put('/api/consultorios/1/estado').send({ activo: false });
    assert.equal(res.status, 409);
    assert.ok(res.body.turnos.length > 0);
  });

  it('una indisponibilidad con turnos pide confirmación y luego los cancela', async () => {
    const bloque = await buscarBloqueLibre(secretaria, laura, pediatria, { desdeDias: 2 });
    await secretaria.post('/api/turnos').send({
      paciente_id: 6, especialidad_id: pediatria, profesional_id: laura, fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio, motivo_consulta: 'x',
    });
    const datos = { profesional_id: laura, fecha_desde: bloque.fecha, fecha_hasta: bloque.fecha, motivo: 'Capacitación' };
    const sinConfirmar = await secretaria.post('/api/indisponibilidades').send(datos);
    assert.equal(sinConfirmar.status, 409);
    assert.equal(sinConfirmar.body.code, 'REQUIERE_CONFIRMACION');
    const res = await secretaria.post('/api/indisponibilidades').send({ ...datos, cancelar_turnos: true });
    assert.equal(res.status, 201);
    assert.ok(res.body.turnos_cancelados >= 1);
    const agenda = await secretaria.get('/api/agenda/disponibilidad').query({ profesional_id: laura, fecha: bloque.fecha });
    assert.equal(agenda.body.bloques.length, 0);
  });

  it('dar de baja un paciente cancela sus turnos y deja de aparecer para turnos', async () => {
    const pedido = await admin.put('/api/pacientes/2/estado').send({ activo: false, motivo: 'Cambio de cobertura' });
    if (pedido.status === 409) {
      assert.equal(pedido.body.code, 'REQUIERE_CONFIRMACION');
    }
    const res = await admin.put('/api/pacientes/2/estado').send({ activo: false, motivo: 'Cambio de cobertura', confirmar: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.activo, false);
    const futuros = await admin.get('/api/turnos').query({ paciente_id: 2, desde: hoy(), estado: 'pendiente,confirmado' });
    assert.ok(futuros.body.items.every((t) => !t.es_futuro));

    const bloque = await buscarBloqueLibre(secretaria, juan, clinica, { desdeDias: 6 });
    const turno = await secretaria.post('/api/turnos').send({
      paciente_id: 2, especialidad_id: clinica, profesional_id: juan, fecha: bloque.fecha,
      hora_inicio: bloque.hora_inicio, motivo_consulta: 'x',
    });
    assert.equal(turno.status, 400);
    assert.match(turno.body.error, /dado de baja/);
  });

  it('inhabilitar un profesional pide confirmación, cancela sus turnos y desactiva su usuario', async () => {
    const pedido = await admin.put(`/api/profesionales/${martin}/estado`).send({ activo: false });
    assert.equal(pedido.status, 409);
    assert.ok(pedido.body.turnos.length > 0);

    const res = await admin.put(`/api/profesionales/${martin}/estado`).send({ activo: false, confirmar: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.activo, false);
    assert.equal(res.body.usuario.activo, false);

    const futuros = await admin.get('/api/turnos').query({ profesional_id: martin, estado: 'pendiente,confirmado', todos: 'true' });
    assert.ok(futuros.body.items.every((t) => !t.es_futuro));
    await assert.rejects(login('martin.sosa'));

    const reactivado = await admin.put(`/api/profesionales/${martin}/estado`).send({ activo: true });
    assert.equal(reactivado.body.activo, true);
    await login('martin.sosa');
  });
});
