import { useState } from 'react';
import { UserPlus, UserRound, X } from 'lucide-react';
import { useApi, useDebounce } from '../../hooks/useApi';
import { formatearDni, nombreCompleto } from '../../lib/format';
import { Avatar, Skeleton } from '../ui/Feedback';
import { Button } from '../ui/Button';
import { SearchInput } from '../ui/Form';
import { Modal } from '../ui/Overlay';
import PacienteForm from './PacienteForm';

/**
 * Buscar paciente activo por nombre o DNI; si no existe, registrarlo sin salir
 * de la pantalla (HU8 criterio 4, HU7 criterio 7).
 */
export default function PacienteSelector({ valor, onChange, error }) {
  const [busqueda, setBusqueda] = useState('');
  const [alta, setAlta] = useState(false);
  const q = useDebounce(busqueda.trim(), 250);
  const resultados = useApi(q.length >= 2 ? '/pacientes' : null, { q, limite: 8 }, { habilitado: q.length >= 2 });

  if (valor) {
    return (
      <div className="choice is-selected" style={{ alignItems: 'center', cursor: 'default' }}>
        <Avatar nombre={nombreCompleto(valor)} />
        <div className="grow">
          <div className="choice__title">{nombreCompleto(valor)}</div>
          <div className="choice__meta">DNI {formatearDni(valor.dni)}</div>
        </div>
        <Button variant="ghost" size="sm" icon={X} onClick={() => onChange(null)}>
          Cambiar
        </Button>
      </div>
    );
  }

  const items = resultados.data?.items ?? [];

  return (
    <div className="stack-sm">
      <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
        <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar por apellido, nombre o DNI…" campoClassName="grow" />
        <Button variant="secondary" icon={UserPlus} onClick={() => setAlta(true)}>
          Nuevo
        </Button>
      </div>
      {error && <span className="field__error">{error}</span>}

      {q.length >= 2 && (
        <div className="card" style={{ maxHeight: 300, overflowY: 'auto' }}>
          {resultados.cargando && (
            <div style={{ padding: '0.75rem' }} className="stack-sm">
              <Skeleton alto={36} />
              <Skeleton alto={36} />
            </div>
          )}
          {!resultados.cargando && items.length === 0 && (
            <div style={{ padding: '1rem' }} className="row-between">
              <span className="muted text-sm">No se encontraron pacientes para “{q}”.</span>
              <Button size="sm" icon={UserPlus} onClick={() => setAlta(true)}>
                Registrar paciente
              </Button>
            </div>
          )}
          {!resultados.cargando &&
            items.map((p) => (
              <button
                key={p.id}
                type="button"
                className="dropdown__item"
                style={{ padding: '0.65rem 0.9rem', borderRadius: 0 }}
                onClick={() => {
                  onChange(p);
                  setBusqueda('');
                }}
              >
                <Avatar nombre={nombreCompleto(p)} tamano="sm" />
                <span className="grow">
                  <span className="strong">{p.apellido}, {p.nombre}</span>
                  <span className="muted text-xs" style={{ display: 'block' }}>
                    DNI {formatearDni(p.dni)}
                  </span>
                </span>
              </button>
            ))}
        </div>
      )}
      {q.length < 2 && (
        <p className="muted text-xs row">
          <UserRound size={14} /> Escribí al menos 2 letras o números para buscar.
        </p>
      )}

      <Modal abierto={alta} onClose={() => setAlta(false)} titulo="Registrar paciente" tamano="lg" cerrarAlClickFuera={false}>
        <PacienteForm
          compacto
          onCancelar={() => setAlta(false)}
          onGuardado={(p) => {
            setAlta(false);
            onChange(p);
          }}
        />
      </Modal>
    </div>
  );
}
