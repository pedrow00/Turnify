import { useCallback, useState } from 'react';
import { ApiError } from '../lib/api';

/**
 * Estado de formulario con errores por campo. Los errores que devuelve la API
 * (error.campos) se muestran junto a cada input (RN-01).
 *
 *   const form = useForm({ nombre: '' });
 *   <Input {...form.campo('nombre')} />
 *   await form.enviar(() => api.post(...));
 */
export function useForm(inicial, { validar } = {}) {
  const [valores, setValores] = useState(inicial);
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [ultimoError, setUltimoError] = useState(null);

  const set = useCallback((campo, valor) => {
    setValores((v) => ({ ...v, [campo]: valor }));
    setErrores((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
    setErrorGeneral('');
  }, []);

  const campo = (nombre) => ({
    name: nombre,
    value: valores[nombre] ?? '',
    error: errores[nombre],
    onChange: (e) => set(nombre, e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e),
  });

  const enviar = async (accion) => {
    setErrorGeneral('');
    setUltimoError(null);
    if (validar) {
      const nuevos = validar(valores) || {};
      const limpios = Object.fromEntries(Object.entries(nuevos).filter(([, v]) => v));
      if (Object.keys(limpios).length) {
        setErrores(limpios);
        return { ok: false };
      }
    }
    setEnviando(true);
    try {
      const data = await accion(valores);
      return { ok: true, data };
    } catch (error) {
      setUltimoError(error);
      if (error instanceof ApiError) {
        if (Object.keys(error.campos).length) setErrores(error.campos);
        setErrorGeneral(error.message);
      } else {
        setErrorGeneral('Ocurrió un error inesperado');
      }
      return { ok: false, error };
    } finally {
      setEnviando(false);
    }
  };

  return { valores, setValores, set, campo, errores, setErrores, errorGeneral, setErrorGeneral, enviando, enviar, ultimoError };
}
