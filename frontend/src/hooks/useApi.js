import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

/**
 * Carga datos de la API y los vuelve a pedir cuando cambian los parametros.
 * Ignora respuestas viejas si los parametros cambiaron mientras tanto.
 *
 *   const { data, cargando, error, recargar } = useApi('/pacientes', { q });
 */
export function useApi(path, params, { habilitado = true } = {}) {
  const [data, setData] = useState(null);
  const [cargando, setCargando] = useState(Boolean(path) && habilitado);
  const [error, setError] = useState(null);
  const pedido = useRef(0);
  const clave = JSON.stringify(params ?? null);

  const cargar = useCallback(async () => {
    if (!path || !habilitado) {
      setCargando(false);
      return;
    }
    const id = ++pedido.current;
    setCargando(true);
    setError(null);
    try {
      const resultado = await api.get(path, JSON.parse(clave));
      if (id === pedido.current) setData(resultado);
    } catch (e) {
      if (id === pedido.current) setError(e);
    } finally {
      if (id === pedido.current) setCargando(false);
    }
  }, [path, clave, habilitado]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return { data, setData, cargando, error, recargar: cargar };
}

/** Valor que se actualiza recien cuando deja de cambiar por `ms` milisegundos. */
export function useDebounce(valor, ms = 300) {
  const [demorado, setDemorado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setDemorado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return demorado;
}
