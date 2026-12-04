import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock,
  HeartPulse,
  IdCard,
  Mail,
  Pencil,
  Phone,
  Stethoscope,
  UserX,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { ACCIONES_HISTORIAL, ESTADOS } from '../../lib/estados';
import { fechaHora, fechaLarga, formatearDni, nombreCompleto } from '../../lib/format';
import { useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { Drawer } from '../ui/Overlay';
import { Button } from '../ui/Button';
import { Alert, Avatar, EstadoBadge, ErrorState, Skeleton } from '../ui/Feedback';
import { CancelarTurnoModal, EditarMotivoModal, ReprogramarTurnoModal } from './TurnoModales';

const describirCambio = (h) => {
  const a = h.valor_anterior ?? {};
  const n = h.valor_nuevo ?? {};
  if (h.accion === 'reprogramacion') {
    return `De ${a.fecha?.split('-').reverse().join('/')} ${a.hora_inicio} a ${n.fecha?.split('-').reverse().join('/')} ${n.hora_inicio}`;
  }
  if (h.accion === 'modificacion') return `Motivo: "${n.motivo_consulta}"`;
  if (a.estado && n.estado) {
    return `${ESTADOS[a.estado]?.etiqueta ?? a.estado} → ${ESTADOS[n.estado]?.etiqueta ?? n.estado}`;
  }
  if (h.accion === 'alta' && n.fecha) return `Para el ${n.fecha.split('-').reverse().join('/')} a las ${n.hora_inicio}`;
  return null;
};

export function HistorialTurno({ historial }) {
  if (!historial?.length) return <p className="muted text-sm">Sin cambios registrados.</p>;
  return (
    <ol className="timeline">
      {historial.map((h) => {
        const color =
          h.accion === 'cancelacion'
            ? ESTADOS.cancelado.color
            : h.valor_nuevo?.estado
              ? ESTADOS[h.valor_nuevo.estado]?.color
              : 'var(--brand-500)';
        const cambio = describirCambio(h);
        return (
          <li key={h.id} className="timeline__item">
            <span className="timeline__dot" style={{ background: color }} />
            <div className="timeline__title">{ACCIONES_HISTORIAL[h.accion] ?? h.accion}</div>
            <div className="timeline__meta">
              {fechaHora(h.fecha)} · {h.usuario}
            </div>
            {(cambio || h.detalle) && (
              <div className="timeline__detail">
                {cambio}
                {cambio && h.detalle ? ' · ' : ''}
                {h.detalle}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Detalle del turno con las acciones que su estado y el rol permiten
 * (HU24 criterio 5) y su historial de cambios (HU44).
 */
export default function TurnoDrawer({ turnoId, onClose, onCambio }) {
  const toast = useToast();
  const { data: turno, cargando, error, recargar } = useApi(turnoId ? `/turnos/${turnoId}` : null);
  const [modal, setModal] = useState(null);
  const [procesando, setProcesando] = useState('');

  const actualizado = async () => {
    setModal(null);
    await recargar();
    onCambio?.();
  };

  const accion = async (clave, fn, mensaje) => {
    setProcesando(clave);
    try {
      await fn();
      toast.success(mensaje);
      await actualizado();
    } catch (e) {
      toast.error('No se pudo completar la acción', e.message);
    } finally {
      setProcesando('');
    }
  };

  const a = turno?.acciones ?? {};
  const footer = turno && (
    <>
      {a.confirmar && (
        <Button
          variant="primary"
          icon={CheckCheck}
          cargando={procesando === 'confirmar'}
          onClick={() => accion('confirmar', () => api.post(`/turnos/${turno.id}/confirmar`), 'Turno confirmado')}
        >
          Confirmar
        </Button>
      )}
      {a.marcar_asistencia && (
        <>
          <Button
            variant="success"
            icon={CheckCircle2}
            cargando={procesando === 'atendido'}
            onClick={() =>
              accion('atendido', () => api.post(`/turnos/${turno.id}/asistencia`, { estado: 'atendido' }), 'Marcado como atendido')
            }
          >
            Atendido
          </Button>
          <Button
            variant="soft-danger"
            icon={UserX}
            cargando={procesando === 'ausente'}
            onClick={() =>
              accion('ausente', () => api.post(`/turnos/${turno.id}/asistencia`, { estado: 'ausente' }), 'Marcado como ausente')
            }
          >
            Ausente
          </Button>
        </>
      )}
      {a.corregir_asistencia && (
        <Button
          variant="secondary"
          cargando={procesando === 'corregir'}
          onClick={() => {
            const nuevo = turno.estado === 'atendido' ? 'ausente' : 'atendido';
            accion('corregir', () => api.post(`/turnos/${turno.id}/asistencia`, { estado: nuevo }), 'Asistencia corregida');
          }}
        >
          Corregir a {turno.estado === 'atendido' ? 'Ausente' : 'Atendido'}
        </Button>
      )}
      {a.reprogramar && (
        <Button variant="secondary" icon={CalendarClock} onClick={() => setModal('reprogramar')}>
          Reprogramar
        </Button>
      )}
      {a.editar_motivo && (
        <Button variant="ghost" icon={Pencil} onClick={() => setModal('motivo')}>
          Motivo
        </Button>
      )}
      {a.cancelar && (
        <Button variant="ghost" icon={XCircle} onClick={() => setModal('cancelar')} style={{ color: 'var(--danger-600)' }}>
          Cancelar
        </Button>
      )}
    </>
  );

  const hayAcciones = Object.values(a).some(Boolean);

  return (
    <Drawer
      abierto={Boolean(turnoId)}
      onClose={onClose}
      titulo="Detalle del turno"
      encabezado={
        turno ? (
          <div className="person">
            <Avatar nombre={nombreCompleto(turno.paciente)} tamano="lg" />
            <div>
              <div className="modal__title">{nombreCompleto(turno.paciente)}</div>
              <div className="row" style={{ marginTop: '0.3rem' }}>
                <EstadoBadge estado={turno.estado} />
                <span className="muted text-sm">Turno #{turno.id}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="modal__title">Detalle del turno</div>
        )
      }
      footer={hayAcciones ? footer : null}
    >
      {cargando && !turno && (
        <div className="stack">
          <Skeleton alto={80} />
          <Skeleton alto={160} />
        </div>
      )}
      {error && <ErrorState error={error} onRetry={recargar} />}
      {turno && (
        <div className="stack" style={{ gap: '1.5rem' }}>
          {turno.estado === 'cancelado' && (
            <Alert tipo="warning" titulo={`Cancelado · solicitado por ${turno.cancelado_por}`}>
              {turno.motivo_cancelacion}
            </Alert>
          )}
          {a.marcar_asistencia && (
            <Alert tipo="info">El turno ya comenzó: registrá si el paciente fue atendido o no se presentó.</Alert>
          )}

          <div>
            <div className="info-row">
              <CalendarDays size={18} />
              <span className="strong">
                {fechaLarga(turno.fecha)}
              </span>
            </div>
            <div className="info-row">
              <Clock size={18} />
              <span>
                {turno.hora_inicio} a {turno.hora_fin} hs
              </span>
            </div>
            <div className="info-row">
              <Stethoscope size={18} />
              <span>{nombreCompleto(turno.profesional)}</span>
            </div>
            <div className="info-row">
              <HeartPulse size={18} />
              <span>{turno.especialidad.nombre}</span>
            </div>
            <div className="info-row">
              <Building2 size={18} />
              <span>
                Consultorio {turno.consultorio.numero} · Piso {turno.consultorio.piso} · {turno.consultorio.ubicacion}
              </span>
            </div>
          </div>

          <div>
            <div className="field__label" style={{ marginBottom: '0.35rem' }}>
              Motivo de consulta
            </div>
            <p style={{ whiteSpace: 'pre-wrap' }}>{turno.motivo_consulta}</p>
          </div>

          <div className="card" style={{ padding: '0.25rem 1rem' }}>
            <div className="info-row">
              <IdCard size={18} />
              <span>
                DNI {formatearDni(turno.paciente.dni)}{' '}
                <Link to={`/pacientes/${turno.paciente.id}`} className="text-sm" onClick={onClose}>
                  · Ver ficha
                </Link>
              </span>
            </div>
            <div className="info-row">
              <Phone size={18} />
              <a href={`tel:${turno.paciente.telefono}`}>{turno.paciente.telefono}</a>
            </div>
            <div className="info-row">
              <Mail size={18} />
              <a href={`mailto:${turno.paciente.email}`}>{turno.paciente.email}</a>
            </div>
          </div>

          <div>
            <h3 className="card__title" style={{ marginBottom: '0.85rem' }}>
              Historial de cambios
            </h3>
            <HistorialTurno historial={turno.historial} />
          </div>
          <p className="muted text-xs">
            Registrado por {turno.creado_por_nombre ?? 'Sistema'} el {fechaHora(turno.fecha_creacion)}
          </p>
        </div>
      )}

      {turno && modal === 'cancelar' && (
        <CancelarTurnoModal turno={turno} abierto onClose={() => setModal(null)} onListo={actualizado} />
      )}
      {turno && modal === 'reprogramar' && (
        <ReprogramarTurnoModal turno={turno} abierto onClose={() => setModal(null)} onListo={actualizado} />
      )}
      {turno && modal === 'motivo' && (
        <EditarMotivoModal turno={turno} abierto onClose={() => setModal(null)} onListo={actualizado} />
      )}
    </Drawer>
  );
}
