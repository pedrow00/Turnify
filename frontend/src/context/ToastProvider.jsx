import { useCallback, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { ToastContext } from './contexts';

const ICONOS = { success: CheckCircle2, error: XCircle, info: Info };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const siguiente = useRef(1);

  const cerrar = useCallback((id) => setToasts((lista) => lista.filter((t) => t.id !== id)), []);

  const mostrar = useCallback(
    (tipo, titulo, texto) => {
      const id = siguiente.current++;
      setToasts((lista) => [...lista.slice(-3), { id, tipo, titulo, texto }]);
      setTimeout(() => cerrar(id), tipo === 'error' ? 6500 : 4000);
    },
    [cerrar]
  );

  const api = useMemo(
    () => ({
      success: (titulo, texto) => mostrar('success', titulo, texto),
      error: (titulo, texto) => mostrar('error', titulo, texto),
      info: (titulo, texto) => mostrar('info', titulo, texto),
    }),
    [mostrar]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const Icono = ICONOS[t.tipo];
          return (
            <div key={t.id} className={`toast toast--${t.tipo}`}>
              <Icono size={20} />
              <div className="grow">
                <div className="toast__title">{t.titulo}</div>
                {t.texto && <div className="toast__text">{t.texto}</div>}
              </div>
              <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={() => cerrar(t.id)} aria-label="Cerrar">
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
