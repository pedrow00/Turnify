import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from './Button';

// Pila de overlays abiertos: Escape cierra solo el de arriba (por ejemplo,
// un modal abierto sobre el panel de un turno).
const pila = [];

/** Cierra con Escape y bloquea el scroll del fondo mientras esta abierto. */
function useOverlay(abierto, onClose) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!abierto) return undefined;
    const token = {};
    pila.push(token);
    const manejar = (e) => {
      if (e.key === 'Escape' && pila[pila.length - 1] === token) onCloseRef.current?.();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', manejar);
    return () => {
      pila.splice(pila.indexOf(token), 1);
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', manejar);
    };
  }, [abierto]);
}

export function Modal({ abierto, onClose, titulo, subtitulo, tamano, children, footer, cerrarAlClickFuera = true }) {
  useOverlay(abierto, onClose);
  if (!abierto) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(e) => cerrarAlClickFuera && e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${tamano ? `modal--${tamano}` : ''}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="modal__header">
          <div>
            <h2 className="modal__title">{titulo}</h2>
            {subtitulo && <p className="modal__subtitle">{subtitulo}</p>}
          </div>
          <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/**
 * Confirmacion antes de acciones irreversibles (RNF-05).
 */
export function ConfirmDialog({
  abierto,
  onClose,
  onConfirm,
  titulo,
  children,
  textoConfirmar = 'Confirmar',
  variante = 'danger',
  cargando = false,
  deshabilitado = false,
}) {
  useOverlay(abierto, onClose);
  if (!abierto) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !cargando && onClose?.()}>
      <div className="modal modal--sm" role="alertdialog" aria-modal="true" aria-label={titulo}>
        <div className="modal__body" style={{ paddingTop: '1.4rem' }}>
          <div className={`confirm__icon ${variante === 'danger' ? 'tone-danger' : 'tone-brand'}`}>
            <AlertTriangle size={22} />
          </div>
          <h2 className="modal__title">{titulo}</h2>
          <div className="muted text-sm" style={{ marginTop: '0.4rem' }}>
            {children}
          </div>
        </div>
        <div className="modal__footer">
          <Button variant="secondary" onClick={onClose} disabled={cargando}>
            Cancelar
          </Button>
          <Button variant={variante} onClick={onConfirm} cargando={cargando} disabled={deshabilitado}>
            {textoConfirmar}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function Drawer({ abierto, onClose, titulo, subtitulo, encabezado, children, footer }) {
  useOverlay(abierto, onClose);
  if (!abierto) return null;
  return createPortal(
    <>
      <div className="drawer-overlay" onMouseDown={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="drawer__header">
          <div className="grow">
            {encabezado ?? (
              <>
                <h2 className="modal__title">{titulo}</h2>
                {subtitulo && <p className="modal__subtitle">{subtitulo}</p>}
              </>
            )}
          </div>
          <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="drawer__body">{children}</div>
        {footer && <div className="drawer__footer">{footer}</div>}
      </aside>
    </>,
    document.body
  );
}
