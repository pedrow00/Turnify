import { useState } from 'react';
import { CalendarClock, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { DIAS_SEMANA, nombreDia } from '../../lib/format';
import { useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Card } from '../ui/Layout';
import { Button, IconButton } from '../ui/Button';
import { Input, Select } from '../ui/Form';
import { Alert, Empty, ErrorState, Skeleton } from '../ui/Feedback';
import { ConfirmDialog, Modal } from '../ui/Overlay';
import TurnosAfectados from './TurnosAfectados';

const DURACIONES = [10, 15, 20, 30, 45, 60];

function FranjaModal({ profesionalId, franja, consultorios, onClose, onListo }) {
  const toast = useToast();
  const [afectados, setAfectados] = useState(null);
  const form = useForm(
    {
      dia_semana: String(franja?.dia_semana ?? 1),
      hora_inicio: franja?.hora_inicio ?? '08:00',
      hora_fin: franja?.hora_fin ?? '12:00',
      consultorio_id: String(franja?.consultorio_id ?? consultorios[0]?.id ?? ''),
    },
    {
      validar: (v) => ({
        hora_fin: v.hora_fin <= v.hora_inicio && 'La hora de fin debe ser posterior a la de inicio',
        consultorio_id: !v.consultorio_id && 'Elegí un consultorio',
      }),
    }
  );

  const guardar = async () => {
    setAfectados(null);
    const r = await form.enviar((v) => {
      const cuerpo = { ...v, dia_semana: Number(v.dia_semana), consultorio_id: Number(v.consultorio_id), profesional_id: profesionalId };
      return franja ? api.put(`/horarios/${franja.id}`, cuerpo) : api.post('/horarios', cuerpo);
    });
    if (r.ok) {
      toast.success(franja ? 'Franja actualizada' : 'Franja agregada', r.data.advertencia ?? undefined);
      onListo();
    } else if (r.error?.code === 'TURNOS_AFECTADOS') {
      setAfectados(r.error.data.turnos);
    }
  };

  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={franja ? 'Modificar franja horaria' : 'Agregar franja horaria'}
      subtitulo="Días y horas en que el profesional atiende en un consultorio."
      tamano="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar} cargando={form.enviando}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="stack">
        {form.errorGeneral && !afectados && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        <TurnosAfectados titulo={form.errorGeneral} turnos={afectados}>
          Reprogramalos o cancelalos antes de cambiar el horario.
        </TurnosAfectados>
        <Select label="Día" opciones={DIAS_SEMANA.map((d) => ({ valor: String(d.valor), etiqueta: d.nombre }))} {...form.campo('dia_semana')} />
        <div className="form-grid">
          <Input label="Desde" type="time" step={300} {...form.campo('hora_inicio')} />
          <Input label="Hasta" type="time" step={300} {...form.campo('hora_fin')} />
        </div>
        <Select
          label="Consultorio"
          placeholder={consultorios.length ? undefined : 'El profesional no tiene consultorios asignados'}
          opciones={consultorios.map((c) => ({ valor: String(c.id), etiqueta: `Consultorio ${c.numero} · Piso ${c.piso}` }))}
          {...form.campo('consultorio_id')}
        />
      </div>
    </Modal>
  );
}

/**
 * Grilla semanal de franjas de atencion (HU15 a HU18) y duracion del turno
 * (HU40) de un profesional.
 */
export default function HorariosEditor({ profesionalId, editable = true }) {
  const toast = useToast();
  const { data, cargando, error, recargar } = useApi(profesionalId ? '/horarios' : null, { profesional_id: profesionalId });
  const ficha = useApi(profesionalId ? `/profesionales/${profesionalId}` : null);
  const [modal, setModal] = useState(null);
  const [borrar, setBorrar] = useState(null);
  const [borrando, setBorrando] = useState(false);
  const [errorBorrar, setErrorBorrar] = useState(null);
  const [guardandoDuracion, setGuardandoDuracion] = useState(false);

  if (error) return <ErrorState error={error} onRetry={recargar} />;
  if (cargando && !data) return <Skeleton alto={220} />;

  const horarios = data?.horarios ?? [];
  const consultorios = (ficha.data?.consultorios ?? []).filter((c) => c.activo);
  const duracion = ficha.data?.duracion_turno ?? data?.profesional?.duracion_turno;
  const activo = data?.profesional?.activo !== false;

  const cambiarDuracion = async (valor) => {
    setGuardandoDuracion(true);
    try {
      await api.put(`/profesionales/${profesionalId}`, { duracion_turno: Number(valor) });
      await ficha.recargar();
      toast.success('Duración actualizada', 'Los turnos ya dados conservan su duración original.');
    } catch (e) {
      toast.error('No se pudo cambiar la duración', e.message);
    } finally {
      setGuardandoDuracion(false);
    }
  };

  const eliminar = async () => {
    setBorrando(true);
    setErrorBorrar(null);
    try {
      await api.del(`/horarios/${borrar.id}`);
      toast.success('Franja eliminada');
      setBorrar(null);
      recargar();
    } catch (e) {
      setErrorBorrar(e);
    } finally {
      setBorrando(false);
    }
  };

  return (
    <div className="stack">
      <Card>
        <div className="row-between">
          <div className="row" style={{ gap: '0.8rem' }}>
            <span className="stat__icon tone-violet">
              <Timer size={20} />
            </span>
            <div>
              <div className="strong">Duración de cada turno</div>
              <div className="muted text-sm">La agenda se divide en bloques de esta duración.</div>
            </div>
          </div>
          {editable && activo ? (
            <Select
              campoClassName=""
              value={String(duracion ?? 15)}
              disabled={guardandoDuracion}
              onChange={(e) => cambiarDuracion(e.target.value)}
              opciones={DURACIONES.map((d) => ({ valor: String(d), etiqueta: `${d} minutos` }))}
            />
          ) : (
            <strong>{duracion} minutos</strong>
          )}
        </div>
      </Card>

      <Card
        titulo="Horarios de atención"
        subtitulo="Franjas semanales de lunes a sábado"
        acciones={
          editable &&
          activo && (
            <Button icon={Plus} size="sm" onClick={() => setModal({})} disabled={!consultorios.length}>
              Agregar franja
            </Button>
          )
        }
      >
        {!activo && <Alert tipo="warning">El profesional está inhabilitado: no recibe turnos.</Alert>}
        {horarios.length === 0 ? (
          <Empty
            icono={CalendarClock}
            titulo="Todavía no hay horarios de atención"
            texto="Sin franjas cargadas no se le pueden dar turnos al profesional."
          >
            {editable && activo && (
              <Button icon={Plus} size="sm" onClick={() => setModal({})} disabled={!consultorios.length}>
                Agregar franja
              </Button>
            )}
          </Empty>
        ) : (
          <div className="week">
            {DIAS_SEMANA.map((d) => {
              const delDia = horarios.filter((h) => h.dia_semana === d.valor);
              return (
                <div key={d.valor} className="week__day">
                  <div className="week__name">{d.nombre}</div>
                  {delDia.length === 0 && <span className="muted text-xs">No atiende</span>}
                  {delDia.map((h) => (
                    <div key={h.id} className="franja">
                      <div className="franja__time">
                        {h.hora_inicio} – {h.hora_fin}
                      </div>
                      <div className="franja__meta">Consultorio {h.consultorio}</div>
                      {editable && activo && (
                        <div className="franja__actions">
                          <IconButton icon={Pencil} label="Modificar franja" onClick={() => setModal(h)} />
                          <IconButton icon={Trash2} label="Eliminar franja" onClick={() => setBorrar(h)} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {modal && (
        <FranjaModal
          profesionalId={profesionalId}
          franja={modal.id ? modal : null}
          consultorios={consultorios}
          onClose={() => setModal(null)}
          onListo={() => {
            setModal(null);
            recargar();
          }}
        />
      )}
      <ConfirmDialog
        abierto={Boolean(borrar)}
        onClose={() => {
          setBorrar(null);
          setErrorBorrar(null);
        }}
        onConfirm={eliminar}
        cargando={borrando}
        deshabilitado={Boolean(errorBorrar)}
        titulo={borrar ? `¿Eliminar la franja del ${nombreDia(borrar.dia_semana).toLowerCase()} de ${borrar.hora_inicio} a ${borrar.hora_fin}?` : ''}
        textoConfirmar="Eliminar"
      >
        {errorBorrar ? (
          <TurnosAfectados titulo={errorBorrar.message} turnos={errorBorrar.data?.turnos} tipo="danger">
            Reprogramalos o cancelalos antes de eliminar la franja.
          </TurnosAfectados>
        ) : (
          'La franja deja de ofrecer turnos disponibles.'
        )}
      </ConfirmDialog>
    </div>
  );
}
