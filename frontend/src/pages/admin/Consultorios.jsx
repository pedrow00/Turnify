import { useState } from 'react';
import { Building2, CalendarSearch, Pencil, Plus, Power, RotateCcw } from 'lucide-react';
import { api } from '../../lib/api';
import { fechaLarga, hoyIso, nombreCompleto } from '../../lib/format';
import { esProfesional, puede } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi, useDebounce } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Card, PageHeader } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { Checkbox, Input, SearchInput, Select } from '../../components/ui/Form';
import { ActivoBadge, Alert, Empty, ErrorState, EstadoBadge, SkeletonRows } from '../../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../../components/ui/Overlay';
import TurnosAfectados from '../../components/profesionales/TurnosAfectados';

function ConsultorioModal({ consultorio, onClose, onListo }) {
  const toast = useToast();
  const especialidades = useApi('/especialidades', { activo: 'true' });
  const [aviso, setAviso] = useState(null);
  const form = useForm(
    {
      numero: consultorio?.numero ?? '',
      piso: consultorio?.piso ?? '',
      ubicacion: consultorio?.ubicacion ?? '',
      especialidad_ids: consultorio?.especialidades.map((e) => e.id) ?? [],
    },
    {
      validar: (v) => ({
        numero: !v.numero.trim() && 'Ingresá el número',
        piso: !v.piso.trim() && 'Ingresá el piso',
        ubicacion: !v.ubicacion.trim() && 'Ingresá la ubicación',
        especialidad_ids: !v.especialidad_ids.length && 'Elegí al menos una especialidad',
      }),
    }
  );
  const v = form.valores;

  const guardar = async (confirmar = false) => {
    const r = await form.enviar((valores) =>
      consultorio ? api.put(`/consultorios/${consultorio.id}`, { ...valores, confirmar }) : api.post('/consultorios', valores)
    );
    if (r.ok) {
      toast.success(consultorio ? 'Consultorio actualizado' : 'Consultorio registrado');
      onListo();
    } else if (r.error?.code === 'REQUIERE_CONFIRMACION') {
      setAviso(r.error.message);
      form.setErrorGeneral('');
    }
  };

  const toggle = (id) =>
    form.set('especialidad_ids', v.especialidad_ids.includes(id) ? v.especialidad_ids.filter((x) => x !== id) : [...v.especialidad_ids, id]);

  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={consultorio ? `Modificar consultorio ${consultorio.numero}` : 'Nuevo consultorio'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant={aviso ? 'danger' : 'primary'} onClick={() => guardar(Boolean(aviso))} cargando={form.enviando}>
            {aviso ? 'Confirmar y guardar' : 'Guardar'}
          </Button>
        </>
      }
    >
      <div className="stack">
        {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        {aviso && <Alert tipo="warning" titulo="Revisá antes de guardar">{aviso}</Alert>}
        <div className="form-grid form-grid--3">
          <Input label="Número" requerido autoFocus {...form.campo('numero')} />
          <Input label="Piso" requerido {...form.campo('piso')} />
          <Input label="Ubicación" requerido placeholder="Ej: Ala Norte" {...form.campo('ubicacion')} />
        </div>
        <div className="field">
          <span className="field__label">
            Especialidades admitidas <span className="req">*</span>
          </span>
          <div className="choice-grid">
            {(especialidades.data ?? []).map((e) => (
              <label key={e.id} className={`choice ${v.especialidad_ids.includes(e.id) ? 'is-selected' : ''}`}>
                <input type="checkbox" checked={v.especialidad_ids.includes(e.id)} onChange={() => toggle(e.id)} />
                <span className="choice__title">{e.nombre}</span>
              </label>
            ))}
          </div>
          {form.errores.especialidad_ids && <span className="field__error">{form.errores.especialidad_ids}</span>}
        </div>
      </div>
    </Modal>
  );
}

/** Turnos activos y franjas libres de un consultorio en un dia (HU12 criterio 3). */
function OcupacionModal({ consultorio, onClose }) {
  const [fecha, setFecha] = useState(hoyIso());
  const { data, cargando } = useApi(`/consultorios/${consultorio.id}/ocupacion`, { fecha });
  const filas = [
    ...(data?.turnos ?? []).map((t) => ({ tipo: 'turno', inicio: t.hora_inicio, fin: t.hora_fin, t })),
    ...(data?.libres ?? []).map((l) => ({ tipo: 'libre', inicio: l.hora_inicio, fin: l.hora_fin, l })),
  ].sort((a, b) => a.inicio.localeCompare(b.inicio));

  return (
    <Modal abierto onClose={onClose} titulo={`Ocupación del consultorio ${consultorio.numero}`} subtitulo={fechaLarga(fecha)} tamano="lg">
      <div className="stack">
        <Input label="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ maxWidth: 220 }} />
        {data?.feriado && <Alert tipo="warning">Feriado: {data.feriado}</Alert>}
        {data?.franjas.length > 0 && (
          <div className="tags">
            {data.franjas.map((f, i) => (
              <span key={i} className="tag">
                {f.hora_inicio}–{f.hora_fin} · {f.profesional}
              </span>
            ))}
          </div>
        )}
        {cargando && !data ? (
          <SkeletonRows filas={4} columnas={2} />
        ) : !filas.length ? (
          <Empty icono={Building2} titulo="Sin atención este día" texto="Ningún profesional tiene franjas en este consultorio ese día." />
        ) : (
          <div className="ocupacion">
            {filas.map((f, i) =>
              f.tipo === 'turno' ? (
                <div key={i} className="ocupacion__fila ocupacion__fila--turno">
                  <strong className="mono">
                    {f.inicio}–{f.fin}
                  </strong>
                  <div className="row-between">
                    <span>
                      {f.t.paciente} · <span className="muted">{f.t.profesional}</span>
                    </span>
                    <EstadoBadge estado={f.t.estado} />
                  </div>
                </div>
              ) : (
                <div key={i} className="ocupacion__fila ocupacion__fila--libre">
                  <strong className="mono">
                    {f.inicio}–{f.fin}
                  </strong>
                  <span>Libre · {f.l.profesional}</span>
                </div>
              )
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Consultorios (HU11 a HU14). */
export default function Consultorios() {
  const { user } = useAuth();
  const toast = useToast();
  const gestionar = puede(user, 'consultorios.gestionar');
  const [busqueda, setBusqueda] = useState('');
  const [especialidad, setEspecialidad] = useState('');
  const [inactivos, setInactivos] = useState(false);
  const q = useDebounce(busqueda.trim(), 300);
  const { data, cargando, error, recargar } = useApi('/consultorios', { q, especialidad_id: especialidad, incluir_inactivos: inactivos ? 'true' : '' });
  const especialidades = useApi('/especialidades');
  const [modal, setModal] = useState(null);
  const [ocupacion, setOcupacion] = useState(null);
  const [cambiar, setCambiar] = useState(null);
  const [errorCambio, setErrorCambio] = useState(null);
  const [procesando, setProcesando] = useState(false);

  const cambiarEstado = async () => {
    setProcesando(true);
    try {
      await api.put(`/consultorios/${cambiar.id}/estado`, { activo: !cambiar.activo });
      toast.success(cambiar.activo ? 'Consultorio dado de baja' : 'Consultorio reactivado');
      setCambiar(null);
      recargar();
    } catch (e) {
      setErrorCambio(e);
    } finally {
      setProcesando(false);
    }
  };

  return (
    <>
      <PageHeader
        titulo={esProfesional(user) ? 'Mis consultorios' : 'Consultorios'}
        subtitulo="Ubicación, especialidades que admite y profesionales asignados."
        acciones={
          gestionar && (
            <Button icon={Plus} onClick={() => setModal({})}>
              Nuevo consultorio
            </Button>
          )
        }
      />
      <Card flush>
        <div className="toolbar">
          <SearchInput label="Buscar" value={busqueda} onChange={setBusqueda} placeholder="Número o ubicación" />
          <Select
            label="Especialidad"
            placeholder="Todas"
            value={especialidad}
            onChange={(e) => setEspecialidad(e.target.value)}
            opciones={(especialidades.data ?? []).map((e) => ({ valor: String(e.id), etiqueta: e.nombre }))}
          />
          <div className="field" style={{ justifyContent: 'flex-end', minHeight: 62 }}>
            <Checkbox label="Mostrar inactivos" checked={inactivos} onChange={(e) => setInactivos(e.target.checked)} />
          </div>
        </div>
        {cargando && !data ? (
          <SkeletonRows filas={5} columnas={5} />
        ) : error ? (
          <ErrorState error={error} onRetry={recargar} />
        ) : !data.length ? (
          <Empty icono={Building2} titulo="No hay consultorios para mostrar" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Consultorio</th>
                  <th>Ubicación</th>
                  <th>Especialidades</th>
                  <th>Profesionales</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className={c.activo ? '' : 'is-muted'}>
                    <td>
                      <div className="cell-main">N° {c.numero}</div>
                    </td>
                    <td>
                      Piso {c.piso} · {c.ubicacion}
                    </td>
                    <td>
                      <div className="tags">
                        {c.especialidades.map((e) => (
                          <span key={e.id} className="tag">
                            {e.nombre}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="text-sm">{c.profesionales.map(nombreCompleto).join(', ') || <span className="muted">—</span>}</td>
                    <td>
                      <ActivoBadge activo={c.activo} etiquetaInactivo="Dado de baja" />
                    </td>
                    <td className="cell-actions">
                      <IconButton icon={CalendarSearch} label="Ver ocupación" onClick={() => setOcupacion(c)} />
                      {gestionar && (
                        <>
                          {c.activo && <IconButton icon={Pencil} label="Modificar" onClick={() => setModal(c)} />}
                          <IconButton icon={c.activo ? Power : RotateCcw} label={c.activo ? 'Dar de baja' : 'Reactivar'} onClick={() => setCambiar(c)} />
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
        <ConsultorioModal
          consultorio={modal.id ? modal : null}
          onClose={() => setModal(null)}
          onListo={() => {
            setModal(null);
            recargar();
          }}
        />
      )}
      {ocupacion && <OcupacionModal consultorio={ocupacion} onClose={() => setOcupacion(null)} />}
      <ConfirmDialog
        abierto={Boolean(cambiar)}
        onClose={() => {
          setCambiar(null);
          setErrorCambio(null);
        }}
        onConfirm={cambiarEstado}
        cargando={procesando}
        deshabilitado={Boolean(errorCambio)}
        variante={cambiar?.activo ? 'danger' : 'primary'}
        titulo={cambiar?.activo ? `¿Dar de baja el consultorio ${cambiar?.numero}?` : `¿Reactivar el consultorio ${cambiar?.numero}?`}
        textoConfirmar={cambiar?.activo ? 'Dar de baja' : 'Reactivar'}
      >
        {errorCambio ? (
          <TurnosAfectados titulo={errorCambio.message} turnos={errorCambio.data?.turnos} tipo="danger" />
        ) : cambiar?.activo ? (
          'Deja de asignarse a turnos y profesionales. Los turnos pasados conservan el número de consultorio.'
        ) : (
          'Vuelve a estar disponible para asignaciones y turnos.'
        )}
        {errorCambio && !errorCambio.data?.turnos && <Alert tipo="danger">{errorCambio.message}</Alert>}
      </ConfirmDialog>
    </>
  );
}
