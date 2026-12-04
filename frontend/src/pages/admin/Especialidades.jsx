import { useState } from 'react';
import { Eye, HeartPulse, Pencil, Plus, Power, RotateCcw } from 'lucide-react';
import { api } from '../../lib/api';
import { nombreCompleto } from '../../lib/format';
import { puede } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Card, PageHeader } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Form';
import { ActivoBadge, Alert, Badge, Empty, ErrorState, SkeletonRows } from '../../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../../components/ui/Overlay';

function EspecialidadModal({ especialidad, onClose, onListo }) {
  const toast = useToast();
  const form = useForm(
    { nombre: especialidad?.nombre ?? '', descripcion: especialidad?.descripcion ?? '' },
    { validar: (v) => ({ nombre: !v.nombre.trim() && 'El nombre es obligatorio' }) }
  );
  const guardar = async (e) => {
    e?.preventDefault();
    const r = await form.enviar((v) =>
      especialidad ? api.put(`/especialidades/${especialidad.id}`, v) : api.post('/especialidades', v)
    );
    if (r.ok) {
      toast.success(especialidad ? 'Especialidad actualizada' : 'Especialidad registrada');
      onListo();
    }
  };
  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={especialidad ? 'Modificar especialidad' : 'Nueva especialidad'}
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
      <form className="stack" onSubmit={guardar} noValidate>
        {form.errorGeneral && !form.errores.nombre && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        <Input label="Nombre" requerido autoFocus maxLength={100} {...form.campo('nombre')} />
        <Textarea label="Descripción" rows={2} maxLength={255} {...form.campo('descripcion')} />
      </form>
    </Modal>
  );
}

function DetalleEspecialidad({ id, onClose }) {
  const { data } = useApi(`/especialidades/${id}`);
  return (
    <Modal abierto onClose={onClose} titulo={data?.nombre ?? 'Especialidad'} subtitulo={data?.descripcion}>
      {!data ? (
        <SkeletonRows filas={3} columnas={2} />
      ) : data.profesionales.length === 0 ? (
        <Empty icono={HeartPulse} titulo="Ningún profesional atiende esta especialidad" />
      ) : (
        <div className="stack-sm">
          {data.profesionales.map((p) => (
            <div key={p.id} className="info-row">
              <span className="grow">
                <strong>{nombreCompleto(p)}</strong>
                <div className="muted text-sm">Matrícula {p.matricula}</div>
              </span>
              {p.es_principal && <span className="tag tag--principal">Principal</span>}
              {!p.activo && <Badge tono="gray">Inhabilitado</Badge>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Catalogo de especialidades (HU5, HU6, HU38). */
export default function Especialidades() {
  const { user } = useAuth();
  const toast = useToast();
  const gestionar = puede(user, 'especialidades.gestionar');
  const [estado, setEstado] = useState('');
  const { data, cargando, error, recargar } = useApi('/especialidades', { activo: estado });
  const [modal, setModal] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [cambiar, setCambiar] = useState(null);
  const [procesando, setProcesando] = useState(false);

  const cambiarEstado = async () => {
    setProcesando(true);
    try {
      await api.put(`/especialidades/${cambiar.id}/estado`, { activo: !cambiar.activo });
      toast.success(cambiar.activo ? 'Especialidad desactivada' : 'Especialidad reactivada');
      setCambiar(null);
      recargar();
    } catch (e) {
      toast.error('No se pudo cambiar el estado', e.message);
      setCambiar(null);
    } finally {
      setProcesando(false);
    }
  };

  return (
    <>
      <PageHeader
        titulo="Especialidades"
        subtitulo="Catálogo de especialidades médicas que se asignan a profesionales y consultorios."
        acciones={
          gestionar && (
            <Button icon={Plus} onClick={() => setModal({})}>
              Nueva especialidad
            </Button>
          )
        }
      />
      <Card flush>
        <div className="toolbar">
          <Select
            label="Estado"
            value={estado}
            onChange={(e) => setEstado(e.target.value)}
            opciones={[
              { valor: '', etiqueta: 'Todas' },
              { valor: 'true', etiqueta: 'Activas' },
              { valor: 'false', etiqueta: 'Desactivadas' },
            ]}
          />
        </div>
        {cargando && !data ? (
          <SkeletonRows filas={6} columnas={4} />
        ) : error ? (
          <ErrorState error={error} onRetry={recargar} />
        ) : !data.length ? (
          <Empty icono={HeartPulse} titulo="No hay especialidades" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Especialidad</th>
                  <th>Profesionales activos</th>
                  <th>Consultorios que la admiten</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((e) => (
                  <tr key={e.id} className={e.activo ? '' : 'is-muted'}>
                    <td>
                      <div className="cell-main">{e.nombre}</div>
                      {e.descripcion && <div className="cell-sub">{e.descripcion}</div>}
                    </td>
                    <td>{e.profesionales_activos}</td>
                    <td>
                      <div className="tags">
                        {e.consultorios.length ? e.consultorios.map((c) => <span key={c.id} className="tag">{c.numero}</span>) : <span className="muted">—</span>}
                      </div>
                    </td>
                    <td>
                      <ActivoBadge activo={e.activo} etiquetaInactivo="Desactivada" />
                    </td>
                    <td className="cell-actions">
                      <IconButton icon={Eye} label="Ver profesionales" onClick={() => setDetalle(e.id)} />
                      {gestionar && (
                        <>
                          <IconButton icon={Pencil} label="Modificar" onClick={() => setModal(e)} />
                          <IconButton icon={e.activo ? Power : RotateCcw} label={e.activo ? 'Desactivar' : 'Reactivar'} onClick={() => setCambiar(e)} />
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {modal && (
        <EspecialidadModal
          especialidad={modal.id ? modal : null}
          onClose={() => setModal(null)}
          onListo={() => {
            setModal(null);
            recargar();
          }}
        />
      )}
      {detalle && <DetalleEspecialidad id={detalle} onClose={() => setDetalle(null)} />}
      <ConfirmDialog
        abierto={Boolean(cambiar)}
        onClose={() => setCambiar(null)}
        onConfirm={cambiarEstado}
        cargando={procesando}
        variante={cambiar?.activo ? 'danger' : 'primary'}
        titulo={cambiar?.activo ? `¿Desactivar ${cambiar?.nombre}?` : `¿Reactivar ${cambiar?.nombre}?`}
        textoConfirmar={cambiar?.activo ? 'Desactivar' : 'Reactivar'}
      >
        {cambiar?.activo
          ? 'Deja de ofrecerse para nuevos turnos y asignaciones. Se sigue viendo en los turnos pasados.'
          : 'Vuelve a estar disponible para profesionales, consultorios y turnos.'}
      </ConfirmDialog>
    </>
  );
}
