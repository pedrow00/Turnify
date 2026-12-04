import { useState } from 'react';
import { CalendarClock, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { SOLICITANTES } from '../../lib/estados';
import { fechaLarga, hoyIso, nombreCompleto } from '../../lib/format';
import { puede } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Modal } from '../ui/Overlay';
import { Button } from '../ui/Button';
import { Input, Segmented, Select, Textarea } from '../ui/Form';
import { Alert } from '../ui/Feedback';
import SlotPicker from './SlotPicker';

/** Cancelar con motivo y quien lo pide (HU22). */
export function CancelarTurnoModal({ turno, abierto, onClose, onListo }) {
  const toast = useToast();
  const form = useForm(
    { motivo: '', solicitado_por: 'paciente' },
    { validar: (v) => ({ motivo: !v.motivo.trim() && 'Indicá el motivo de la cancelación' }) }
  );

  const confirmar = async () => {
    const r = await form.enviar((v) => api.post(`/turnos/${turno.id}/cancelar`, v));
    if (r.ok) {
      toast.success('Turno cancelado', 'El horario quedó disponible');
      onListo?.(r.data);
    }
  };

  return (
    <Modal
      abierto={abierto}
      onClose={onClose}
      titulo="¿Está seguro que desea cancelar este turno?"
      subtitulo={`${nombreCompleto(turno.paciente)} · ${fechaLarga(turno.fecha)} a las ${turno.hora_inicio}`}
      tamano="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={form.enviando}>
            Volver
          </Button>
          <Button variant="danger" icon={XCircle} onClick={confirmar} cargando={form.enviando}>
            Cancelar turno
          </Button>
        </>
      }
    >
      <div className="stack">
        {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        <div className="field">
          <span className="field__label">¿Quién pide la cancelación?</span>
          <Segmented
            label="Solicitante"
            opciones={SOLICITANTES}
            valor={form.valores.solicitado_por}
            onChange={(v) => form.set('solicitado_por', v)}
          />
        </div>
        <Textarea label="Motivo" requerido rows={3} placeholder="Ej: el paciente avisó que viaja" autoFocus {...form.campo('motivo')} />
      </div>
    </Modal>
  );
}

/** Reprogramar (HU21, HU25): nueva fecha, hora y, para administracion, profesional. */
export function ReprogramarTurnoModal({ turno, abierto, onClose, onListo }) {
  const { user } = useAuth();
  const toast = useToast();
  const puedeCambiarProfesional = puede(user, 'turnos.filtrarProfesional');
  const [profesionalId, setProfesionalId] = useState(String(turno.profesional_id));
  const [fecha, setFecha] = useState(turno.fecha >= hoyIso() ? turno.fecha : hoyIso());
  const [bloque, setBloque] = useState(null);
  const form = useForm({});
  const profesionales = useApi(
    puedeCambiarProfesional ? '/profesionales/para-turnos' : null,
    { especialidad_id: turno.especialidad_id },
    { habilitado: puedeCambiarProfesional }
  );

  const guardar = async () => {
    const r = await form.enviar(() =>
      api.put(`/turnos/${turno.id}`, {
        fecha,
        hora_inicio: bloque.hora_inicio,
        profesional_id: Number(profesionalId),
      })
    );
    if (r.ok) {
      toast.success('Turno reprogramado', `${fechaLarga(fecha)} a las ${bloque.hora_inicio}. Quedó pendiente de confirmar.`);
      onListo?.(r.data);
    }
  };

  return (
    <Modal
      abierto={abierto}
      onClose={onClose}
      titulo="Reprogramar turno"
      subtitulo={`${nombreCompleto(turno.paciente)} · ${turno.especialidad.nombre}`}
      tamano="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button icon={CalendarClock} onClick={guardar} disabled={!bloque} cargando={form.enviando}>
            Reprogramar
          </Button>
        </>
      }
    >
      <div className="stack">
        <Alert tipo="info">
          Actual: <strong>{fechaLarga(turno.fecha)}</strong> a las <strong>{turno.hora_inicio}</strong> con{' '}
          {nombreCompleto(turno.profesional)}. Al reprogramar, el turno vuelve a quedar <strong>Pendiente</strong>.
        </Alert>
        {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        <div className="form-grid">
          {puedeCambiarProfesional && (
            <Select
              label="Profesional"
              value={profesionalId}
              onChange={(e) => {
                setProfesionalId(e.target.value);
                setBloque(null);
              }}
              opciones={(profesionales.data ?? []).map((p) => ({ valor: String(p.id), etiqueta: nombreCompleto(p) }))}
            />
          )}
          <Input
            label="Nueva fecha"
            type="date"
            min={hoyIso()}
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              setBloque(null);
            }}
          />
        </div>
        <SlotPicker
          profesionalId={profesionalId}
          fecha={fecha}
          especialidadId={turno.especialidad_id}
          excluirTurnoId={turno.id}
          valor={bloque?.hora_inicio}
          onChange={setBloque}
        />
      </div>
    </Modal>
  );
}

/** Editar solo el motivo de consulta (HU21 criterio 2): no cambia el estado. */
export function EditarMotivoModal({ turno, abierto, onClose, onListo }) {
  const toast = useToast();
  const form = useForm(
    { motivo_consulta: turno.motivo_consulta ?? '' },
    { validar: (v) => ({ motivo_consulta: !v.motivo_consulta.trim() && 'Ingresá el motivo' }) }
  );
  const guardar = async () => {
    const r = await form.enviar((v) => api.put(`/turnos/${turno.id}`, v));
    if (r.ok) {
      toast.success('Motivo actualizado');
      onListo?.(r.data);
    }
  };
  return (
    <Modal
      abierto={abierto}
      onClose={onClose}
      titulo="Editar motivo de consulta"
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
      {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
      <Textarea label="Motivo de consulta" rows={4} autoFocus maxLength={500} {...form.campo('motivo_consulta')} />
    </Modal>
  );
}
