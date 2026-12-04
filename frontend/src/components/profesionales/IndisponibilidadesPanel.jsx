import { useState } from 'react';
import { CalendarOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { fechaCorta, hoyIso } from '../../lib/format';
import { useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Card } from '../ui/Layout';
import { Button, IconButton } from '../ui/Button';
import { Checkbox, Input, Textarea } from '../ui/Form';
import { Alert, Badge, Empty, Skeleton } from '../ui/Feedback';
import { ConfirmDialog, Modal } from '../ui/Overlay';
import TurnosAfectados from './TurnosAfectados';

function IndisponibilidadModal({ profesionalId, periodo, onClose, onListo }) {
  const toast = useToast();
  const [afectados, setAfectados] = useState(null);
  const form = useForm({
    solo_franja: Boolean(periodo?.hora_inicio),
    fecha_desde: periodo?.fecha_desde ?? hoyIso(),
    fecha_hasta: periodo?.fecha_hasta ?? hoyIso(),
    hora_inicio: periodo?.hora_inicio ?? '08:00',
    hora_fin: periodo?.hora_fin ?? '12:00',
    motivo: periodo?.motivo ?? '',
  });
  const v = form.valores;

  const guardar = async (cancelar_turnos = false) => {
    const r = await form.enviar((valores) => {
      const cuerpo = { ...valores, profesional_id: profesionalId, cancelar_turnos };
      return periodo ? api.put(`/indisponibilidades/${periodo.id}`, cuerpo) : api.post('/indisponibilidades', cuerpo);
    });
    if (r.ok) {
      const cancelados = r.data.turnos_cancelados;
      toast.success('Período guardado', cancelados ? `Se cancelaron ${cancelados} turnos` : undefined);
      onListo();
    } else if (r.error?.code === 'REQUIERE_CONFIRMACION') {
      setAfectados(r.error.data.turnos);
      form.setErrorGeneral('');
    }
  };

  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={periodo ? 'Modificar período sin atención' : 'Registrar período sin atención'}
      subtitulo="Vacaciones, congresos o imprevistos. En ese período no se ofrecen turnos."
      footer={
        afectados ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Volver y reprogramar
            </Button>
            <Button variant="danger" onClick={() => guardar(true)} cargando={form.enviando}>
              Cancelar {afectados.length} turnos y guardar
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={() => guardar(false)} cargando={form.enviando}>
              Guardar
            </Button>
          </>
        )
      }
    >
      <div className="stack">
        {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        <TurnosAfectados titulo={`Hay ${afectados?.length} turnos en ese período`} turnos={afectados}>
          Podés cancelarlos todos con el motivo “Indisponibilidad del profesional” o volver y reprogramarlos.
        </TurnosAfectados>
        <Checkbox
          label="Solo una franja de un día"
          checked={v.solo_franja}
          onChange={(e) => {
            form.set('solo_franja', e.target.checked);
            setAfectados(null);
          }}
        />
        <div className="form-grid">
          <Input label={v.solo_franja ? 'Fecha' : 'Desde'} type="date" min={hoyIso()} {...form.campo('fecha_desde')} />
          {!v.solo_franja && <Input label="Hasta" type="date" min={v.fecha_desde} {...form.campo('fecha_hasta')} />}
          {v.solo_franja && (
            <>
              <Input label="Hora de inicio" type="time" {...form.campo('hora_inicio')} />
              <Input label="Hora de fin" type="time" {...form.campo('hora_fin')} />
            </>
          )}
        </div>
        <Textarea label="Motivo" requerido rows={2} maxLength={200} placeholder="Ej: vacaciones, congreso…" {...form.campo('motivo')} />
      </div>
    </Modal>
  );
}

/** Periodos de indisponibilidad del profesional (HU37). */
export default function IndisponibilidadesPanel({ profesionalId, editable = true }) {
  const toast = useToast();
  const { data, cargando, recargar } = useApi(profesionalId ? '/indisponibilidades' : null, { profesional_id: profesionalId });
  const [modal, setModal] = useState(null);
  const [borrar, setBorrar] = useState(null);
  const [borrando, setBorrando] = useState(false);

  const eliminar = async () => {
    setBorrando(true);
    try {
      await api.del(`/indisponibilidades/${borrar.id}`);
      toast.success('Período eliminado', 'Esos días vuelven a tener disponibilidad.');
      setBorrar(null);
      recargar();
    } catch (e) {
      toast.error('No se pudo eliminar', e.message);
    } finally {
      setBorrando(false);
    }
  };

  return (
    <Card
      titulo="Períodos sin atención"
      subtitulo="Vacaciones, licencias, congresos o imprevistos vigentes y futuros"
      flush
      acciones={
        editable && (
          <Button icon={Plus} size="sm" variant="secondary" onClick={() => setModal({})}>
            Registrar período
          </Button>
        )
      }
    >
      {cargando && !data ? (
        <div style={{ padding: '1rem' }}>
          <Skeleton alto={60} />
        </div>
      ) : !data?.length ? (
        <Empty icono={CalendarOff} titulo="Sin períodos cargados" texto="El profesional atiende en todos sus horarios." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Período</th>
                <th>Horario</th>
                <th>Motivo</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((i) => (
                <tr key={i.id}>
                  <td className="nowrap">
                    {i.fecha_desde === i.fecha_hasta ? fechaCorta(i.fecha_desde) : `${fechaCorta(i.fecha_desde)} al ${fechaCorta(i.fecha_hasta)}`}
                  </td>
                  <td>{i.hora_inicio ? `${i.hora_inicio} a ${i.hora_fin}` : 'Día completo'}</td>
                  <td>{i.motivo}</td>
                  <td>{i.editable ? <Badge tono="brand">Programado</Badge> : <Badge tono="warning">En curso</Badge>}</td>
                  <td className="cell-actions">
                    {editable && i.editable && (
                      <>
                        <IconButton icon={Pencil} label="Modificar" onClick={() => setModal(i)} />
                        <IconButton icon={Trash2} label="Eliminar" onClick={() => setBorrar(i)} />
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal && (
        <IndisponibilidadModal
          profesionalId={profesionalId}
          periodo={modal.id ? modal : null}
          onClose={() => setModal(null)}
          onListo={() => {
            setModal(null);
            recargar();
          }}
        />
      )}
      <ConfirmDialog
        abierto={Boolean(borrar)}
        onClose={() => setBorrar(null)}
        onConfirm={eliminar}
        cargando={borrando}
        titulo="¿Eliminar el período sin atención?"
        textoConfirmar="Eliminar"
      >
        Esos días vuelven a tener horarios disponibles. Los turnos que se cancelaron no se restauran.
      </ConfirmDialog>
    </Card>
  );
}
