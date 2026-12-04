import { AlertCircle, AlertTriangle, CheckCircle2, Info, Inbox } from 'lucide-react';
import { ESTADOS } from '../../lib/estados';
import { colorAvatar, iniciales } from '../../lib/format';

export function Badge({ tono = 'gray', children, punto = false }) {
  return (
    <span className={`badge badge--${tono}`}>
      {punto && <span className="badge__dot" />}
      {children}
    </span>
  );
}

export function EstadoBadge({ estado }) {
  const info = ESTADOS[estado];
  return (
    <span className={`badge badge--${estado}`}>
      <span className="badge__dot" />
      {info?.etiqueta ?? estado}
    </span>
  );
}

export function ActivoBadge({ activo, etiquetaInactivo = 'Inactivo' }) {
  return activo ? (
    <Badge tono="success" punto>
      Activo
    </Badge>
  ) : (
    <Badge tono="gray" punto>
      {etiquetaInactivo}
    </Badge>
  );
}

const ICONOS_ALERTA = { info: Info, warning: AlertTriangle, danger: AlertCircle, success: CheckCircle2 };

export function Alert({ tipo = 'info', titulo, children, className = '' }) {
  const Icono = ICONOS_ALERTA[tipo];
  return (
    <div className={`alert alert--${tipo} ${className}`} role={tipo === 'danger' ? 'alert' : undefined}>
      <Icono size={18} />
      <div className="grow">
        {titulo && <div className="alert__title">{titulo}</div>}
        {children}
      </div>
    </div>
  );
}

export function Empty({ icono: Icono = Inbox, titulo, texto, children }) {
  return (
    <div className="empty">
      <div className="empty__icon">
        <Icono size={24} />
      </div>
      <div className="empty__title">{titulo}</div>
      {texto && <p className="empty__text">{texto}</p>}
      {children && <div style={{ marginTop: '0.75rem' }}>{children}</div>}
    </div>
  );
}

export function Skeleton({ alto = 14, ancho = '100%', className = '', style }) {
  return <div className={`skeleton ${className}`} style={{ height: alto, width: ancho, ...style }} />;
}

export function SkeletonRows({ filas = 5, columnas = 4 }) {
  return (
    <div style={{ padding: '1rem 1.25rem' }} className="stack">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="row" style={{ gap: '1rem', flexWrap: 'nowrap' }}>
          {Array.from({ length: columnas }, (__, j) => (
            <Skeleton key={j} alto={14} ancho={j === 0 ? '30%' : `${18 + ((i + j) % 3) * 6}%`} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <Empty
      icono={AlertCircle}
      titulo={error?.status === 404 ? 'No encontramos lo que buscás' : 'No se pudieron cargar los datos'}
      texto={error?.status === 404 ? 'Puede que no exista o que no tengas acceso.' : error?.message}
    >
      {onRetry && error?.status !== 404 && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </Empty>
  );
}

export function Avatar({ nombre, foto, tamano }) {
  return (
    <span className={`avatar ${tamano ? `avatar--${tamano}` : ''}`} style={{ background: colorAvatar(nombre) }} aria-hidden="true">
      {foto ? <img src={foto} alt="" /> : iniciales(nombre)}
    </span>
  );
}
