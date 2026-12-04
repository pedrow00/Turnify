import { fechaCorta } from '../../lib/format';
import { Alert } from '../ui/Feedback';

/** Lista de turnos afectados que devuelve la API en un 409. */
export default function TurnosAfectados({ titulo, turnos, children, tipo = 'warning' }) {
  if (!turnos?.length) return null;
  return (
    <Alert tipo={tipo} titulo={titulo}>
      {children}
      <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem', maxHeight: 180, overflowY: 'auto' }}>
        {turnos.map((t) => (
          <li key={t.id}>
            {fechaCorta(t.fecha)} {t.hora_inicio} · {t.paciente}
            {t.profesional ? ` · ${t.profesional}` : ''}
          </li>
        ))}
      </ul>
    </Alert>
  );
}
