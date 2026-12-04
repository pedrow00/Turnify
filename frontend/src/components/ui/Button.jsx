import { Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Button({
  variant = 'primary',
  size,
  block = false,
  icon: Icono,
  cargando = false,
  className = '',
  children,
  to,
  type = 'button',
  ...props
}) {
  const clases = ['btn', `btn--${variant}`, size && `btn--${size}`, block && 'btn--block', className]
    .filter(Boolean)
    .join(' ');
  const contenido = (
    <>
      {cargando ? <Loader2 size={16} className="spin" /> : Icono && <Icono size={16} />}
      {children}
    </>
  );
  if (to) {
    return (
      <Link to={to} className={clases} {...props}>
        {contenido}
      </Link>
    );
  }
  return (
    <button type={type} className={clases} {...props} disabled={cargando || props.disabled}>
      {contenido}
    </button>
  );
}

export function IconButton({ icon: Icono, label, variant = 'ghost', size = 'sm', className = '', ...props }) {
  return (
    <button
      type="button"
      className={`btn btn--${variant} btn--icon btn--${size} ${className}`}
      aria-label={label}
      title={label}
      {...props}
    >
      <Icono size={16} />
    </button>
  );
}
