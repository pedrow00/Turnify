import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarCheck2, CalendarSearch, Check, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import { fechaLarga, fechaMedia, hoyIso, nombreCompleto } from '../../lib/format';
import { esProfesional, puede } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { PageHeader, Card } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Form';
import { Alert, Skeleton } from '../../components/ui/Feedback';
import PacienteSelector from '../../components/pacientes/PacienteSelector';
import SlotPicker from '../../components/turnos/SlotPicker';

/** Proximos horarios libres de toda una especialidad (HU23 criterio 7). */
function ProximosLibres({ especialidadId, onElegir }) {
  const { data, cargando } = useApi('/agenda/proximos', { especialidad_id: especialidadId, limite: 12 });
  if (cargando) return <Skeleton alto={90} />;
  const horarios = data?.horarios ?? [];
  if (!horarios.length) return <p className="muted text-sm">No hay horarios libres en los próximos 14 días.</p>;
  return (
    <div className="choice-grid">
      {horarios.map((h) => (
        <button
          key={`${h.profesional.id}-${h.fecha}-${h.hora_inicio}`}
          type="button"
          className="choice"
          onClick={() => onElegir(h)}
        >
          <CalendarCheck2 size={18} className="muted" />
          <span>
            <span className="choice__title" style={{ display: 'block' }}>
              {fechaMedia(h.fecha)} · {h.hora_inicio}
            </span>
            <span className="choice__meta">{nombreCompleto(h.profesional)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function Paso({ numero, titulo, hecho, activo }) {
  return (
    <div className={`step ${hecho ? 'is-done' : activo ? 'is-active' : ''}`}>
      <span className="step__num">{hecho ? <Check size={14} /> : numero}</span>
      {titulo}
    </div>
  );
}

/**
 * Alta de turno (HU19). Pide paciente, especialidad, profesional, fecha y uno
 * de los horarios libres que calcula el backend; antes de confirmar muestra
 * un resumen (HU23 criterio 5).
 */
export default function NuevoTurno() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const profesionalFijo = esProfesional(user) ? String(user.profesional_id) : null;
  const elegirConsultorio = puede(user, 'turnos.elegirConsultorio');

  const [paciente, setPaciente] = useState(null);
  const [especialidadId, setEspecialidadId] = useState(params.get('especialidad_id') ?? '');
  const [profesionalId, setProfesionalId] = useState(profesionalFijo ?? params.get('profesional_id') ?? '');
  const [fecha, setFecha] = useState(params.get('fecha') ?? hoyIso());
  const [bloque, setBloque] = useState(params.get('hora') ? { hora_inicio: params.get('hora') } : null);
  const [consultorioId, setConsultorioId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Paciente preseleccionado desde su ficha ("Dar turno").
  const pacienteParam = params.get('paciente_id');
  useEffect(() => {
    if (!pacienteParam) return;
    api
      .get(`/pacientes/${pacienteParam}`)
      .then((p) => p.activo && setPaciente(p))
      .catch(() => {});
  }, [pacienteParam]);

  const especialidades = useApi('/especialidades', { para_turnos: 'true' });
  const profesionales = useApi('/profesionales/para-turnos', especialidadId ? { especialidad_id: especialidadId } : {});
  const consultorios = useApi(
    elegirConsultorio && especialidadId ? '/consultorios' : null,
    { especialidad_id: especialidadId },
    { habilitado: elegirConsultorio && Boolean(especialidadId) }
  );

  // Si el profesional viene preseleccionado (desde la agenda), se toma su
  // especialidad principal cuando todavia no hay una elegida.
  const profesionalSel = useMemo(
    () => (profesionales.data ?? []).find((p) => String(p.id) === String(profesionalId)),
    [profesionales.data, profesionalId]
  );
  const especialidadesVisibles = useMemo(() => {
    const todas = especialidades.data ?? [];
    if (!profesionalSel || especialidadId) return todas;
    return todas.filter((e) => profesionalSel.especialidad_ids.includes(e.id));
  }, [especialidades.data, profesionalSel, especialidadId]);

  const especialidadSel = (especialidades.data ?? []).find((e) => String(e.id) === String(especialidadId));
  // Consultorios asignados al profesional que admiten la especialidad (RN-10).
  const consultoriosCompatibles = (consultorios.data ?? []).filter((c) =>
    c.profesionales.some((p) => String(p.id) === String(profesionalId))
  );

  const pasos = [
    Boolean(paciente),
    Boolean(especialidadId && profesionalId),
    Boolean(bloque),
    Boolean(motivo.trim()),
  ];
  const pasoActivo = pasos.findIndex((p) => !p);

  const elegirProximo = (h) => {
    setProfesionalId(String(h.profesional.id));
    setFecha(h.fecha);
    setBloque({ hora_inicio: h.hora_inicio, hora_fin: h.hora_fin, consultorio: h.consultorio });
  };

  const confirmar = async () => {
    const nuevos = {
      paciente_id: !paciente && 'Elegí el paciente',
      especialidad_id: !especialidadId && 'Elegí la especialidad',
      profesional_id: !profesionalId && 'Elegí el profesional',
      hora_inicio: !bloque && 'Elegí un horario',
      motivo_consulta: !motivo.trim() && 'Ingresá el motivo de consulta',
    };
    if (Object.values(nuevos).some(Boolean)) {
      setErrores(nuevos);
      return;
    }
    setGuardando(true);
    setErrorGeneral('');
    try {
      const turno = await api.post('/turnos', {
        paciente_id: paciente.id,
        especialidad_id: Number(especialidadId),
        profesional_id: Number(profesionalId),
        fecha,
        hora_inicio: bloque.hora_inicio,
        motivo_consulta: motivo.trim(),
        consultorio_id: consultorioId ? Number(consultorioId) : undefined,
      });
      toast.success('Turno registrado', `Para el ${fechaLarga(turno.fecha)} a las ${turno.hora_inicio}`);
      navigate(`/agenda?fecha=${turno.fecha}&turno=${turno.id}`);
    } catch (e) {
      setErrorGeneral(e.message);
      if (e.campos) setErrores(e.campos);
      if (e.status === 409) setBloque(null);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <PageHeader
        titulo="Nuevo turno"
        subtitulo="Elegí el paciente, la especialidad y un horario libre del profesional."
        migas={[{ etiqueta: 'Turnos', to: '/turnos' }, { etiqueta: 'Nuevo turno' }]}
      />

      <div className="steps">
        {['Paciente', 'Profesional', 'Horario', 'Confirmación'].map((t, i) => (
          <Paso key={t} numero={i + 1} titulo={t} hecho={pasos[i]} activo={pasoActivo === i} />
        ))}
      </div>

      <div className="grid grid--sidebar">
        <div className="stack" style={{ gap: '1.25rem' }}>
          <Card titulo="1. Paciente">
            <PacienteSelector
              valor={paciente}
              error={errores.paciente_id}
              onChange={(p) => {
                setPaciente(p);
                setErrores((e) => ({ ...e, paciente_id: undefined }));
              }}
            />
          </Card>

          <Card titulo="2. Especialidad y profesional">
            <div className="form-grid">
              <Select
                label="Especialidad"
                requerido
                placeholder="Elegí la especialidad"
                value={especialidadId}
                error={errores.especialidad_id}
                onChange={(e) => {
                  setEspecialidadId(e.target.value);
                  if (!profesionalFijo && !profesionalSel?.especialidad_ids.includes(Number(e.target.value))) {
                    setProfesionalId('');
                  }
                  setBloque(null);
                  setConsultorioId('');
                }}
                opciones={especialidadesVisibles.map((e) => ({ valor: String(e.id), etiqueta: e.nombre }))}
              />
              <Select
                label="Profesional"
                requerido
                disabled={Boolean(profesionalFijo)}
                placeholder={especialidadId ? 'Elegí el profesional' : 'Primero elegí la especialidad'}
                value={profesionalId}
                error={errores.profesional_id}
                onChange={(e) => {
                  setProfesionalId(e.target.value);
                  setBloque(null);
                  setConsultorioId('');
                }}
                opciones={(profesionales.data ?? []).map((p) => ({ valor: String(p.id), etiqueta: nombreCompleto(p) }))}
              />
            </div>
            {especialidadId && !profesionalId && !profesionalFijo && (
              <div style={{ marginTop: '1.25rem' }}>
                <div className="form-section__title">
                  <Sparkles size={18} /> Próximos horarios libres de {especialidadSel?.nombre}
                </div>
                <ProximosLibres especialidadId={especialidadId} onElegir={elegirProximo} />
              </div>
            )}
          </Card>

          <Card titulo="3. Fecha y horario">
            <div className="stack">
              <Input
                label="Fecha"
                type="date"
                min={hoyIso()}
                value={fecha}
                campoClassName=""
                onChange={(e) => {
                  setFecha(e.target.value);
                  setBloque(null);
                }}
                style={{ maxWidth: 220 }}
              />
              <SlotPicker
                profesionalId={profesionalId}
                fecha={fecha}
                especialidadId={especialidadId}
                valor={bloque?.hora_inicio}
                onChange={(b) => {
                  setBloque(b);
                  setErrores((e) => ({ ...e, hora_inicio: undefined }));
                }}
              />
              {errores.hora_inicio && <span className="field__error">{errores.hora_inicio}</span>}
            </div>
          </Card>

          <Card titulo="4. Motivo de consulta">
            <Textarea
              label="Motivo"
              requerido
              rows={3}
              maxLength={500}
              placeholder="Ej: control anual, dolor de rodilla, revisión de estudios…"
              value={motivo}
              error={errores.motivo_consulta}
              onChange={(e) => {
                setMotivo(e.target.value);
                setErrores((x) => ({ ...x, motivo_consulta: undefined }));
              }}
            />
          </Card>
        </div>

        <div style={{ position: 'sticky', top: 'calc(var(--topbar-h) + 1rem)' }} className="stack">
          <Card titulo="Resumen">
            <div className="summary">
              <dl className="details details--1" style={{ gap: '0.8rem' }}>
                <div>
                  <dt>Paciente</dt>
                  <dd>{paciente ? nombreCompleto(paciente) : '—'}</dd>
                </div>
                <div>
                  <dt>Especialidad</dt>
                  <dd>{especialidadSel?.nombre ?? '—'}</dd>
                </div>
                <div>
                  <dt>Profesional</dt>
                  <dd>{profesionalSel ? nombreCompleto(profesionalSel) : '—'}</dd>
                </div>
                <div>
                  <dt>Fecha y hora</dt>
                  <dd>
                    {bloque ? `${fechaLarga(fecha)} · ${bloque.hora_inicio}${bloque.hora_fin ? ` a ${bloque.hora_fin}` : ''}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Consultorio</dt>
                  <dd>{bloque?.consultorio ? `Consultorio ${bloque.consultorio.numero}` : bloque ? 'Se asigna automáticamente' : '—'}</dd>
                </div>
              </dl>
            </div>

            {elegirConsultorio && bloque && consultoriosCompatibles.length > 1 && (
              <div style={{ marginTop: '1rem' }}>
                <Select
                  label="Cambiar consultorio"
                  hint="Opcional: debe admitir la especialidad y estar libre"
                  placeholder="Automático"
                  value={consultorioId}
                  onChange={(e) => setConsultorioId(e.target.value)}
                  opciones={consultoriosCompatibles.map((c) => ({ valor: String(c.id), etiqueta: `Consultorio ${c.numero}` }))}
                />
              </div>
            )}

            {errorGeneral && (
              <Alert tipo="danger" className="" titulo="No se pudo registrar">
                {errorGeneral}
              </Alert>
            )}
            <div className="stack-sm" style={{ marginTop: '1rem' }}>
              <Button size="lg" block icon={CalendarCheck2} onClick={confirmar} cargando={guardando}>
                Confirmar turno
              </Button>
              <Button variant="ghost" block icon={CalendarSearch} to="/agenda">
                Ver agenda
              </Button>
            </div>
            <p className="muted text-xs" style={{ marginTop: '0.75rem' }}>
              El turno queda <strong>Pendiente</strong> hasta que el paciente confirme su asistencia.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
