import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, AUTH_EVENT } from '../lib/api';
import { AuthContext } from './contexts';

/**
 * Estado de la sesion. Escucha los avisos del cliente HTTP: si la sesion
 * expiro o la cuenta se desactivo, limpia el usuario y guarda el motivo para
 * mostrarlo en el login (HU29 criterio 7).
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [avisoSesion, setAvisoSesion] = useState('');
  const userRef = useRef(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const refrescar = useCallback(async () => {
    try {
      const data = await api.get('/auth/me', null, { silencioso: true });
      setUser(data);
      return data;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refrescar().finally(() => setCargando(false));
  }, [refrescar]);

  useEffect(() => {
    const manejar = (evento) => {
      const { status, code, message } = evento.detail ?? {};
      if (code === 'DEBE_CAMBIAR_PASSWORD') {
        setUser((actual) => (actual ? { ...actual, debe_cambiar_password: true } : actual));
        return;
      }
      if (status === 401) {
        if (userRef.current) setAvisoSesion(message || 'Tu sesión expiró. Iniciá sesión de nuevo.');
        setUser(null);
      }
    };
    window.addEventListener(AUTH_EVENT, manejar);
    return () => window.removeEventListener(AUTH_EVENT, manejar);
  }, []);

  const login = useCallback(async (identificador, password) => {
    const data = await api.post('/auth/login', { identificador, password });
    setAvisoSesion('');
    setUser(data);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {}, { silencioso: true });
    } finally {
      setUser(null);
    }
  }, []);

  const valor = useMemo(
    () => ({ user, cargando, login, logout, refrescar, avisoSesion, limpiarAviso: () => setAvisoSesion('') }),
    [user, cargando, login, logout, refrescar, avisoSesion]
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}
