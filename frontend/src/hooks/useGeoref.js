import { useEffect, useState } from 'react';

/**
 * Provincias y localidades de la API GeoRef del Gobierno argentino. Si la API
 * no responde (por ejemplo, sin internet), `manual` pasa a true y el
 * formulario permite escribir provincia y localidad a mano.
 */
const BASE = 'https://apis.datos.gob.ar/georef/api';
const cache = { provincias: null, localidades: new Map() };

const ordenar = (lista) => [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

export function useGeoref(provinciaIdParam, provinciaNombre) {
  const [provincias, setProvincias] = useState(cache.provincias ?? []);
  const [localidades, setLocalidades] = useState([]);
  const [cargandoLocalidades, setCargandoLocalidades] = useState(false);
  const [manual, setManual] = useState(false);
  // Se puede pedir por id (pacientes) o por nombre (profesionales).
  const provinciaId =
    provinciaIdParam || (provinciaNombre ? provincias.find((p) => p.nombre === provinciaNombre)?.id ?? null : null);

  useEffect(() => {
    if (cache.provincias) return undefined;
    let activo = true;
    const controlador = new AbortController();
    const timeout = setTimeout(() => controlador.abort(), 6000);
    fetch(`${BASE}/provincias?campos=id,nombre&max=30`, { signal: controlador.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('GeoRef'))))
      .then((data) => {
        cache.provincias = ordenar(data.provincias ?? []);
        if (activo) setProvincias(cache.provincias);
      })
      .catch(() => activo && setManual(true))
      .finally(() => clearTimeout(timeout));
    return () => {
      activo = false;
      controlador.abort();
    };
  }, []);

  useEffect(() => {
    if (!provinciaId || manual) {
      setLocalidades([]);
      return undefined;
    }
    if (cache.localidades.has(provinciaId)) {
      setLocalidades(cache.localidades.get(provinciaId));
      return undefined;
    }
    let activo = true;
    setCargandoLocalidades(true);
    fetch(`${BASE}/localidades?provincia=${encodeURIComponent(provinciaId)}&campos=id,nombre&max=2000`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('GeoRef'))))
      .then((data) => {
        const lista = ordenar(
          // GeoRef repite nombres de localidad en distintos departamentos.
          (data.localidades ?? []).filter((l, i, arr) => arr.findIndex((x) => x.nombre === l.nombre) === i)
        );
        cache.localidades.set(provinciaId, lista);
        if (activo) setLocalidades(lista);
      })
      .catch(() => activo && setManual(true))
      .finally(() => activo && setCargandoLocalidades(false));
    return () => {
      activo = false;
    };
  }, [provinciaId, manual]);

  return { provincias, localidades, cargandoLocalidades, manual, setManual };
}
