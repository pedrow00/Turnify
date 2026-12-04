import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  CalendarPlus,
  ClipboardList,
  IdCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RotateCcw,
  UserRound,
  UserX,
} from 'lucide-react';
import { api } from '../../lib/api';
import { LISTA_ESTADOS } from '../../lib/estados';
import { fechaCorta, fechaHora, formatearDni, nombreCompleto } from '../../lib/format';
import { puede, esProfesional } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { Card, Details, PageHeader, Tabs } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Form';
import { ActivoBadge, Alert, Avatar, Badge, Empty, ErrorState, EstadoBadge, Skeleton } from '../../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../../components/ui/Overlay';
import TurnoDrawer from '../../components/turnos/TurnoDrawer';
import PacienteForm from '../../components/pacientes/PacienteForm';

/** Historial de turnos del paciente con resumen (HU39). */
function HistorialPaciente({ pacienteId }) {
  const [filtros, setFiltros] = useState({ estado: '', desde: '', hasta: '' });
  const [turnoId, setTurnoId] = useState(null);
  const { data, cargando, recargar } = useApi(`/pacientes/${pacienteId}/turnos`, filtros);
  const r = data?.resumen;

  return (
    <div className="stack">
      {r && (
        <div className="grid grid--4">
          {[
            ['Total', r.total, 'gray'],
            ['Atendidos', r.atendidos, 'success'],
            ['Ausentes', r.ausentes, 'danger'],
            ['Cancelados', r.cancelados, 'gray'],
          ].map(([etiqueta, valor, tono]) => (
            <div key={etiqueta} className="card stat" style={{ padding: '0.85rem 1rem' }}>
              <div>
                <div className="stat__label">{etiqueta}</div>
                <div className="stat__value" style={{ fontSize: '1.4rem', color: tono === 'success' ? 'var(--success-600)' : tono === 'danger' ? 'var(--danger-600)' : undefined }}>
                  {valor}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <Card flush>
        <div className="toolbar">
          <Select
            label="Estado"
            placeholder="Todos"
            value={filtros.estado}
            onChange={(e) => setFiltros((f) => ({ ...f, estado: e.target.value }))}
            opciones={LISTA_ESTADOS.map((e) => ({ valor: e.valor, etiqueta: e.etiqueta }))}
          />
          <Input label="Desde" type="date" value={filtros.desde} onChange={(e) => setFiltros((f) => ({ ...f, desde: e.target.value }))} />
          <Input label="Hasta" type="date" value={filtros.hasta} onChange={(e) => setFiltros((f) => ({ ...f, hasta: e.target.value }))} />
        </div>
        {cargando && !data ? (
          <div style={{ padding: '1rem' }}>
            <Skeleton alto={120} />
          </div>
        ) : !data?.turnos.length ? (
          <Empty icono={ClipboardList} titulo="Sin turnos" texto="Este paciente no tiene turnos con los filtros elegidos." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Hora</th>
                  <th>Profesional</th>
                  <th>Especialidad</th>
                  <th>Consultorio</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {data.turnos.map((t) => (
                  <tr key={t.id} className="is-clickable" onClick={() => setTurnoId(t.id)}>
                    <td className="nowrap">{fechaCorta(t.fecha)}</td>
                    <td className="mono">{t.hora_inicio}</td>
                    <td>{nombreCompleto(t.profesional)}</td>
                    <td>{t.especialidad.nombre}</td>
                    <td>{t.consultorio.numero}</td>
                    <td>
                      <EstadoBadge estado={t.estado} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <TurnoDrawer turnoId={turnoId} onClose={() => setTurnoId(null)} onCambio={recargar} />
    </div>
  );
}

/** Baja logica con motivo y confirmacion de turnos futuros (HU10). */
function BajaPacienteModal({ paciente, abierto, onClose, onListo }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [turnos, setTurnos] = useState(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    if (motivo.trim().length < 3) {
      setError('Indicá el motivo de la baja');
      return;
    }
    setEnviando(true);
    setError('');
    try {
      const r = await api.put(`/pacientes/${paciente.id}/estado`, { activo: false, motivo, confirmar: Boolean(turnos) });
      toast.success('Paciente dado de baja', turnos?.length ? `Se cancelaron ${turnos.length} turnos futuros` : undefined);
      onListo(r);
    } catch (e) {
      if (e.code === 'REQUIERE_CONFIRMACION') setTurnos(e.data.turnos);
      else setError(e.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto={abierto}
      onClose={onClose}
      titulo={`Dar de baja a ${nombreCompleto(paciente)}`}
      subtitulo="El paciente deja de estar disponible para turnos. Su historial se conserva."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" icon={UserX} onClick={enviar} cargando={enviando}>
            {turnos ? `Dar de baja y cancelar ${turnos.length} turnos` : 'Dar de baja'}
          </Button>
        </>
      }
    >
      <div className="stack">
        {error && <Alert tipo="danger">{error}</Alert>}
        <Textarea label="Motivo de la baja" requerido rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
        {turnos && (
          <Alert tipo="warning" titulo={`Tiene ${turnos.length} turnos futuros`}>
            Al confirmar pasarán a Cancelado con el motivo “Paciente dado de baja”:
            <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem' }}>
              {turnos.slice(0, 6).map((t) => (
                <li key={t.id}>
                  {fechaCorta(t.fecha)} {t.hora_inicio} · {t.profesional} ({t.especialidad})
                </li>
              ))}
              {turnos.length > 6 && <li>y {turnos.length - 6} más…</li>}
            </ul>
          </Alert>
        )}
      </div>
    </Modal>
  );
}

export default function PacienteDetalle() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: p, setData, cargando, error, recargar } = useApi(`/pacientes/${id}`);
  const [tab, setTab] = useState('datos');
  const [modal, setModal] = useState(null);
  const [reactivando, setReactivando] = useState(false);

  if (error) return <ErrorState error={error} onRetry={recargar} />;
  if (cargando && !p) return <Skeleton alto={320} />;

  const puedeEditar = p.activo && (puede(user, 'pacientes.editar') || esProfesional(user));
  const domicilio = [p.calle && `${p.calle} ${p.numero ?? ''}`.trim(), p.piso && `Piso ${p.piso}`, p.dpto && `Dpto ${p.dpto}`]
    .filter(Boolean)
    .join(', ');

  const reactivar = async () => {
    setReactivando(true);
    try {
      setData(await api.put(`/pacientes/${p.id}/estado`, { activo: true }));
      toast.success('Paciente reactivado');
      setModal(null);
    } catch (e) {
      toast.error('No se pudo reactivar', e.message);
    } finally {
      setReactivando(false);
    }
  };

  return (
    <>
      <PageHeader
        migas={[{ etiqueta: 'Pacientes', to: '/pacientes' }, { etiqueta: nombreCompleto(p) }]}
        titulo={`${p.apellido}, ${p.nombre}`}
        acciones={
          <>
            {p.activo && (
              <Button icon={CalendarPlus} variant="secondary" onClick={() => navigate(`/turnos/nuevo?paciente_id=${p.id}`)}>
                Dar turno
              </Button>
            )}
            {puedeEditar && (
              <Button icon={Pencil} onClick={() => setModal('editar')}>
                Editar
              </Button>
            )}
            {puede(user, 'pacientes.estado') &&
              (p.activo ? (
                <Button variant="soft-danger" icon={UserX} onClick={() => setModal('baja')}>
                  Dar de baja
                </Button>
              ) : (
                <Button variant="success" icon={RotateCcw} onClick={() => setModal('reactivar')}>
                  Reactivar
                </Button>
              ))}
          </>
        }
      />

      {!p.activo && (
        <Alert tipo="warning" titulo="Paciente dado de baja">
          {p.motivo_baja} · {fechaHora(p.fecha_baja)} {p.baja_por_nombre && `por ${p.baja_por_nombre}`}
        </Alert>
      )}

      <div className="card" style={{ marginTop: p.activo ? 0 : '1.25rem', marginBottom: '1.25rem' }}>
        <div className="profile-hero">
          <Avatar nombre={nombreCompleto(p)} tamano="xl" />
          <div className="grow">
            <div className="row">
              <h2 style={{ fontSize: 'var(--fs-xl)' }}>{nombreCompleto(p)}</h2>
              <ActivoBadge activo={p.activo} etiquetaInactivo="Dado de baja" />
            </div>
            <div className="row muted text-sm" style={{ marginTop: '0.35rem', gap: '1rem' }}>
              <span className="row" style={{ gap: '0.3rem' }}>
                <IdCard size={15} /> DNI {formatearDni(p.dni)}
              </span>
              <span className="row" style={{ gap: '0.3rem' }}>
                <UserRound size={15} /> {p.edad} años
              </span>
              <span className="row" style={{ gap: '0.3rem' }}>
                <Phone size={15} /> {p.telefono}
              </span>
              <span className="row" style={{ gap: '0.3rem' }}>
                <Mail size={15} /> {p.email}
              </span>
            </div>
          </div>
          <div className="tags">
            {p.obras_sociales.length ? (
              p.obras_sociales.map((o) => (
                <Badge key={o.id} tono="brand">
                  {o.nombre}
                </Badge>
              ))
            ) : (
              <Badge tono="gray">Particular</Badge>
            )}
          </div>
        </div>
      </div>

      <Tabs
        activa={tab}
        onChange={setTab}
        tabs={[
          { id: 'datos', etiqueta: 'Datos', icono: UserRound },
          { id: 'turnos', etiqueta: 'Turnos', icono: ClipboardList },
        ]}
      />

      {tab === 'datos' && (
        <div className="grid grid--2">
          <Card titulo="Datos personales">
            <Details
              items={[
                { etiqueta: 'Nombre', valor: p.nombre },
                { etiqueta: 'Apellido', valor: p.apellido },
                { etiqueta: 'DNI', valor: formatearDni(p.dni) },
                { etiqueta: 'Fecha de nacimiento', valor: `${fechaCorta(p.fecha_nacimiento)} (${p.edad} años)` },
                { etiqueta: 'Sexo', valor: p.sexo },
                { etiqueta: 'Teléfono', valor: p.telefono },
                { etiqueta: 'Email', valor: p.email, ancho: true },
              ]}
            />
          </Card>
          <Card titulo="Domicilio">
            <div className="info-row">
              <MapPin size={18} />
              <span>
                {domicilio || 'Sin calle cargada'}
                <div className="muted text-sm">
                  {p.localidad_nombre}, {p.provincia_nombre} {p.codigo_postal && `(CP ${p.codigo_postal})`}
                </div>
              </span>
            </div>
          </Card>
          <Card titulo="Cobertura médica">
            {p.obras_sociales.length ? (
              <Details items={p.obras_sociales.map((o) => ({ etiqueta: o.nombre, valor: o.numero_afiliado ? `Afiliado N° ${o.numero_afiliado}` : 'Sin número cargado' }))} />
            ) : (
              <p className="muted">Particular (sin obra social)</p>
            )}
          </Card>
          <Card titulo="Observaciones">
            <p style={{ whiteSpace: 'pre-wrap' }} className={p.observaciones ? '' : 'muted'}>
              {p.observaciones || 'Sin observaciones'}
            </p>
            <p className="muted text-xs" style={{ marginTop: '1rem' }}>
              Registrado el {fechaHora(p.fecha_creacion)} {p.creado_por_nombre && `por ${p.creado_por_nombre}`}
              {p.fecha_modificacion && ` · Modificado el ${fechaHora(p.fecha_modificacion)} por ${p.modificado_por_nombre ?? '—'}`}
            </p>
          </Card>
        </div>
      )}

      {tab === 'turnos' && <HistorialPaciente pacienteId={p.id} />}

      <Modal abierto={modal === 'editar'} onClose={() => setModal(null)} titulo="Editar paciente" tamano="xl" cerrarAlClickFuera={false}>
        <PacienteForm
          paciente={p}
          onCancelar={() => setModal(null)}
          onGuardado={(nuevo) => {
            setData(nuevo);
            setModal(null);
          }}
        />
      </Modal>
      {modal === 'baja' && (
        <BajaPacienteModal
          paciente={p}
          abierto
          onClose={() => setModal(null)}
          onListo={(nuevo) => {
            setData(nuevo);
            setModal(null);
          }}
        />
      )}
      <ConfirmDialog
        abierto={modal === 'reactivar'}
        onClose={() => setModal(null)}
        onConfirm={reactivar}
        cargando={reactivando}
        variante="primary"
        titulo="¿Reactivar paciente?"
        textoConfirmar="Reactivar"
      >
        Volverá a estar disponible para recibir turnos.
      </ConfirmDialog>
    </>
  );
}
