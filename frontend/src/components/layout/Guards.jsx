import { Navigate, useLocation } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';
import { useAuth } from '../../context/contexts';
import { puede } from '../../lib/permisos';
import { Button } from '../ui/Button';

export function LoadingScreen() {
  return (
    <div className="loading-screen">
      <div style={{ display: 'grid', placeItems: 'center', gap: '0.75rem' }}>
        <img src="/LogoSinLetras.png" alt="" />
        <span>Cargando Turnify…</span>
      </div>
    </div>
  );
}

/** Exige sesion; si la contrasena es temporal, solo deja cambiarla (HU35). */
export function RequireAuth({ children }) {
  const { user, cargando } = useAuth();
  const location = useLocation();
  if (cargando) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace state={{ desde: location.pathname }} />;
  if (user.debe_cambiar_password && location.pathname !== '/cambiar-password') {
    return <Navigate to="/cambiar-password" replace />;
  }
  return children;
}

export function NoAutorizado() {
  return (
    <div className="error-page">
      <div className="stack" style={{ alignItems: 'center' }}>
        <div className="empty__icon tone-danger" style={{ width: 64, height: 64 }}>
          <ShieldOff size={30} />
        </div>
        <h1 style={{ fontSize: 'var(--fs-2xl)' }}>No tenés permiso para acceder a esta sección</h1>
        <p className="muted">Si creés que es un error, consultá con el administrador.</p>
        <Button to="/">Volver al inicio</Button>
      </div>
    </div>
  );
}

/** Si el rol no tiene el permiso, muestra el aviso en lugar de la pantalla (HU32 criterio 2). */
export function RequirePermiso({ permiso, children }) {
  const { user } = useAuth();
  if (!puede(user, permiso)) return <NoAutorizado />;
  return children;
}

export function NoEncontrado() {
  return (
    <div className="error-page">
      <div className="stack" style={{ alignItems: 'center' }}>
        <div className="error-page__code">404</div>
        <h1 style={{ fontSize: 'var(--fs-xl)' }}>No encontramos esta página</h1>
        <p className="muted">Puede que el enlace esté mal escrito o que la página ya no exista.</p>
        <Button to="/">Volver al inicio</Button>
      </div>
    </div>
  );
}
