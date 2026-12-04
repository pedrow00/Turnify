import { useState } from 'react';
import { Pencil, Plus, Power, RotateCcw, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Card, PageHeader } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { Input } from '../../components/ui/Form';
import { ActivoBadge, Alert, Empty, ErrorState, SkeletonRows } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Overlay';

function ObraModal({ obra, onClose, onListo }) {
  const toast = useToast();
  const form = useForm({ nombre: obra?.nombre ?? '' }, { validar: (v) => ({ nombre: !v.nombre.trim() && 'Ingresá el nombre' }) });
  const guardar = async (e) => {
    e?.preventDefault();
    const r = await form.enviar((v) => (obra ? api.put(`/obras-sociales/${obra.id}`, v) : api.post('/obras-sociales', v)));
    if (r.ok) {
      toast.success(obra ? 'Obra social actualizada' : 'Obra social registrada');
      onListo();
    }
  };
  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={obra ? 'Modificar obra social' : 'Nueva obra social'}
      tamano="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar} cargando={form.enviando}>
            Guardar
          </Button>
        </>
      }
    >
      <form onSubmit={guardar} className="stack" noValidate>
        {form.errorGeneral && !form.errores.nombre && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        <Input label="Nombre" requerido autoFocus {...form.campo('nombre')} />
      </form>
    </Modal>
  );
}

/** Obras sociales y prepagas que se asignan a los pacientes. */
export default function ObrasSociales() {
  const toast = useToast();
  const { data, cargando, error, recargar } = useApi('/obras-sociales');
  const [modal, setModal] = useState(null);

  const cambiarEstado = async (o) => {
    try {
      await api.put(`/obras-sociales/${o.id}/estado`, { activo: !o.activo });
      toast.success(o.activo ? 'Obra social desactivada' : 'Obra social reactivada');
      recargar();
    } catch (e) {
      toast.error('No se pudo cambiar el estado', e.message);
    }
  };

  return (
    <>
      <PageHeader
        titulo="Obras sociales"
        subtitulo="Coberturas que se pueden asignar a los pacientes. Las desactivadas dejan de ofrecerse en nuevas altas."
        acciones={
          <Button icon={Plus} onClick={() => setModal({})}>
            Nueva obra social
          </Button>
        }
      />
      <Card flush>
        {cargando && !data ? (
          <SkeletonRows filas={5} columnas={3} />
        ) : error ? (
          <ErrorState error={error} onRetry={recargar} />
        ) : !data.length ? (
          <Empty icono={ShieldCheck} titulo="No hay obras sociales" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Pacientes activos</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((o) => (
                  <tr key={o.id} className={o.activo ? '' : 'is-muted'}>
                    <td className="cell-main">{o.nombre}</td>
                    <td>{o.pacientes}</td>
                    <td>
                      <ActivoBadge activo={o.activo} etiquetaInactivo="Desactivada" />
                    </td>
                    <td className="cell-actions">
                      <IconButton icon={Pencil} label="Modificar" onClick={() => setModal(o)} />
                      <IconButton icon={o.activo ? Power : RotateCcw} label={o.activo ? 'Desactivar' : 'Reactivar'} onClick={() => cambiarEstado(o)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {modal && (
        <ObraModal
          obra={modal.id ? modal : null}
          onClose={() => setModal(null)}
          onListo={() => {
            setModal(null);
            recargar();
          }}
        />
      )}
    </>
  );
}
