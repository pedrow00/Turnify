import { CalendarX2 } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { Empty, Skeleton } from '../ui/Feedback';

/**
 * Horarios de un profesional en una fecha (HU23). Solo se pueden elegir los
 * libres; los ocupados y bloqueados se muestran deshabilitados.
 */
export default function SlotPicker({ profesionalId, fecha, especialidadId, excluirTurnoId, valor, onChange }) {
  const habilitado = Boolean(profesionalId && fecha);
  const { data, cargando, error } = useApi(
    habilitado ? '/agenda/disponibilidad' : null,
    { profesional_id: profesionalId, fecha, especialidad_id: especialidadId, excluir_turno_id: excluirTurnoId },
    { habilitado }
  );

  if (!habilitado) {
    return <p className="muted text-sm">Elegí profesional y fecha para ver los horarios.</p>;
  }
  if (cargando) {
    return (
      <div className="slots">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} alto={38} />
        ))}
      </div>
    );
  }
  if (error) return <p className="field__error">{error.message}</p>;

  const bloques = data?.bloques ?? [];
  const libres = bloques.filter((b) => b.estado === 'libre').length;

  if (!bloques.length) {
    return <Empty icono={CalendarX2} titulo="Sin horarios disponibles" texto={data?.motivo ?? 'No hay horarios para esta fecha'} />;
  }

  return (
    <div className="stack-sm">
      <div className="row-between">
        <span className="text-sm muted">
          {libres} horario{libres === 1 ? '' : 's'} libre{libres === 1 ? '' : 's'} · turnos de {data.profesional.duracion_turno} min
        </span>
        <div className="legend">
          <span>
            <i style={{ background: 'var(--surface)', border: '1px solid var(--border-strong)' }} /> Libre
          </span>
          <span>
            <i style={{ background: 'var(--gray-100)' }} /> Ocupado
          </span>
        </div>
      </div>
      <div className="slots" role="listbox" aria-label="Horarios">
        {bloques.map((b) => (
          <button
            key={b.hora_inicio}
            type="button"
            role="option"
            aria-selected={valor === b.hora_inicio}
            className={`slot ${valor === b.hora_inicio ? 'is-selected' : ''} ${b.estado === 'no_disponible' ? 'slot--bloqueado' : ''}`}
            disabled={b.estado !== 'libre'}
            title={b.estado === 'libre' ? `Consultorio ${b.consultorio?.numero ?? ''}` : b.detalle || 'Ocupado'}
            onClick={() => onChange(b)}
          >
            {b.hora_inicio}
          </button>
        ))}
      </div>
    </div>
  );
}
