import { useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  CalendarOff,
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
import { fechaCorta, fechaHora, hoyIso, nombreCompleto, nombreDia, sumarDias } from '../../lib/format';
import { esProfesional, puede } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { Card, Details, PageHeader, Tabs } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Button';
import { Alert, Avatar, Badge, Empty, ErrorState, EstadoBadge, Skeleton } from '../../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../../components/ui/Overlay';
import ProfesionalForm from '../../components/profesionales/ProfesionalForm';
import HorariosEditor from '../../components/profesionales/HorariosEditor';
import IndisponibilidadesPanel from '../../components/profesionales/IndisponibilidadesPanel';
import TurnosAfectados from '../../components/profesionales/TurnosAfectados';
import TurnoDrawer from '../../components/turnos/TurnoDrawer';

function ProximosTurnos({ profesionalId }) {
  const [turnoId, setTurnoId] = useState(null);
  const { data, cargando, recargar } = useApi('/turnos', {
    profesional_id: profesionalId,
    desde: hoyIso(),
    hasta: sumarDias(hoyIso(), 30),
    estado: 'pendiente,confirmado',
  });
  if (cargando && !data) return <Skeleton alto={160} />;
  return (
    <Card titulo="Próximos turnos" subtitulo="Pendientes y confirmados de los próximos 30 días" flush>
      {!data?.items.length ? (
        <Empty icono={ClipboardList} titulo="Sin turnos próximos" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Hora</th>
                <th>Paciente</th>
                <th>Especialidad</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id} className="is-clickable" onClick={() => setTurnoId(t.id)}>
                  <td>{fechaCorta(t.fecha)}</td>
                  <td className="mono">{t.hora_inicio}</td>
                  <td>{nombreCompleto(t.paciente)}</td>
                  <td>{t.especialidad.nombre}</td>
                  <td>
                    <EstadoBadge estado={t.estado} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <TurnoDrawer turnoId={turnoId} onClose={() => setTurnoId(null)} onCambio={recargar} />
    </Card>
  );
}

/** Inhabilitar (HU4) con aviso de turnos futuros, o reactivar (HU36). */
function EstadoProfesionalDialog({ profesional, onClose, onListo }) {
  const toast = useToast();
  const [turnos, setTurnos] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const inhabilitar = profesional.activo;

  const confirmar = async () => {
    setEnviando(true);
    setError('');
    try {
      const r = await api.put(`/profesionales/${profesional.id}/estado`, { activo: !inhabilitar, confirmar: Boolean(turnos) });
      toast.success(inhabilitar ? 'Profesional inhabilitado' : 'Profesional reactivado', turnos?.length ? `Se cancelaron ${turnos.length} turnos futuros` : undefined);
      onListo(r);
    } catch (e) {
      if (e.code === 'REQUIERE_CONFIRMACION') setTurnos(e.data.turnos);
      else setError(e.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <ConfirmDialog
      abierto
      onClose={onClose}
      onConfirm={confirmar}
      cargando={enviando}
      variante={inhabilitar ? 'danger' : 'primary'}
      titulo={inhabilitar ? `¿Inhabilitar a ${nombreCompleto(profesional)}?` : `¿Reactivar a ${nombreCompleto(profesional)}?`}
      textoConfirmar={inhabilitar ? (turnos ? `Inhabilitar y cancelar ${turnos.length} turnos` : 'Inhabilitar') : 'Reactivar'}
    >
      <div className="stack-sm">
        {error && <Alert tipo="danger">{error}</Alert>}
        {inhabilitar ? (
          <>
            <span>No recibirá más turnos y su usuario se desactiva. Su historial se conserva.</span>
            <TurnosAfectados titulo={`Tiene ${turnos?.length} turnos futuros`} turnos={turnos}>
              Al confirmar pasarán a Cancelado con el motivo “Profesional inhabilitado”.
            </TurnosAfectados>
          </>
        ) : (
          <span>Vuelve a recibir turnos si tiene horarios cargados y se reactiva su usuario. Los turnos cancelados no se restauran.</span>
        )}
      </div>
    </ConfirmDialog>
  );
}

export default function ProfesionalDetalle() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: p, setData, cargando, error, recargar } = useApi(`/profesionales/${id}`);
  const [tab, setTab] = useState('datos');
  const [modal, setModal] = useState(null);

  if (error) return <ErrorState error={error} onRetry={recargar} />;
  if (cargando && !p) return <Skeleton alto={320} />;

  const propio = esProfesional(user);
  const puedeEditar = p.activo && (puede(user, 'profesionales.editar') || propio);
  const domicilio = [p.calle && `${p.calle} ${p.numero ?? ''}`.trim(), p.piso && `Piso ${p.piso}`, p.departamento && `Dpto ${p.departamento}`]
    .filter(Boolean)
    .join(', ');

  return (
    <>
      <PageHeader
        migas={propio ? undefined : [{ etiqueta: 'Profesionales', to: '/profesionales' }, { etiqueta: nombreCompleto(p) }]}
        titulo={propio ? 'Mi ficha' : nombreCompleto(p)}
        acciones={
          <>
            {puedeEditar && (
              <Button icon={Pencil} onClick={() => setModal('editar')}>
                {propio ? 'Editar mis datos' : 'Editar'}
              </Button>
            )}
            {puede(user, 'profesionales.estado') &&
              (p.activo ? (
                <Button variant="soft-danger" icon={UserX} onClick={() => setModal('estado')}>
                  Inhabilitar
                </Button>
              ) : (
                <Button variant="success" icon={RotateCcw} onClick={() => setModal('estado')}>
                  Reactivar
                </Button>
              ))}
          </>
        }
      />

      {!p.activo && (
        <Alert tipo="warning" titulo="Profesional inhabilitado">
          Desde el {fechaHora(p.fecha_baja)}. No recibe turnos ni puede iniciar sesión.
        </Alert>
      )}

      <div className="card" style={{ margin: `${p.activo ? 0 : '1.25rem'} 0 1.25rem` }}>
        <div className="profile-hero">
          <Avatar nombre={nombreCompleto(p)} foto={p.foto_url} tamano="xl" />
          <div className="grow">
            <div className="row">
              <h2 style={{ fontSize: 'var(--fs-xl)' }}>{nombreCompleto(p)}</h2>
              {p.activo ? <Badge tono="success" punto>Activo</Badge> : <Badge tono="danger" punto>Inhabilitado</Badge>}
            </div>
            <div style={{ color: 'var(--brand-700)', fontWeight: 600, marginTop: '0.2rem' }}>{p.especialidad_principal?.nombre}</div>
            <div className="row muted text-sm" style={{ marginTop: '0.35rem', gap: '1rem' }}>
              <span className="row" style={{ gap: '0.3rem' }}>
                <Phone size={15} /> {p.telefono}
              </span>
              <span className="row" style={{ gap: '0.3rem' }}>
                <Mail size={15} /> {p.email}
              </span>
              <span className="row" style={{ gap: '0.3rem' }}>
                <Building2 size={15} /> Consultorios {p.consultorios.map((c) => c.numero).join(', ')}
              </span>
            </div>
          </div>
        </div>
      </div>

      <Tabs
        activa={tab}
        onChange={setTab}
        tabs={[
          { id: 'datos', etiqueta: 'Datos', icono: UserRound },
          { id: 'horarios', etiqueta: 'Horarios', icono: CalendarClock, contador: p.horarios.length },
          { id: 'ausencias', etiqueta: 'Períodos sin atención', icono: CalendarOff, contador: p.indisponibilidades.length },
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
                { etiqueta: 'CUIL', valor: p.cuil_formateado },
                { etiqueta: 'Sexo', valor: p.sexo },
                { etiqueta: 'Teléfono', valor: p.telefono },
                { etiqueta: 'Email', valor: p.email },
                { etiqueta: 'Domicilio', valor: [domicilio, p.localidad_nombre, p.provincia_nombre].filter(Boolean).join(' · '), ancho: true },
              ]}
            />
          </Card>
          <Card titulo="Especialidades y matrículas">
            <div className="stack-sm">
              {p.especialidades.map((e) => (
                <div key={e.id} className="info-row">
                  <IdCard size={18} />
                  <span className="grow">
                    <strong>{e.nombre}</strong>
                    <div className="muted text-sm">Matrícula {e.matricula}</div>
                  </span>
                  {e.es_principal && <span className="tag tag--principal">Principal</span>}
                </div>
              ))}
            </div>
          </Card>
          <Card titulo="Consultorios asignados">
            {p.consultorios.map((c) => (
              <div key={c.id} className="info-row">
                <MapPin size={18} />
                <span>
                  Consultorio <strong>{c.numero}</strong> · Piso {c.piso} · {c.ubicacion}
                </span>
                {!c.activo && <Badge tono="gray">Dado de baja</Badge>}
              </div>
            ))}
          </Card>
          <Card titulo="Atención">
            <Details
              items={[
                { etiqueta: 'Duración de turno', valor: `${p.duracion_turno} minutos` },
                { etiqueta: 'Franjas semanales', valor: p.horarios.length },
                {
                  etiqueta: 'Días de atención',
                  valor: [...new Set(p.horarios.map((h) => h.dia_semana))].map(nombreDia).join(', ') || 'Sin horarios',
                  ancho: true,
                },
                { etiqueta: 'Usuario', valor: p.usuario ? `${p.usuario.nombre_usuario}${p.usuario.activo ? '' : ' (desactivado)'}` : 'Sin usuario' },
              ]}
            />
          </Card>
        </div>
      )}

      {tab === 'horarios' && <HorariosEditor profesionalId={p.id} editable={puede(user, 'horarios.gestionar')} />}
      {tab === 'ausencias' && <IndisponibilidadesPanel profesionalId={p.id} editable={p.activo} />}
      {tab === 'turnos' && <ProximosTurnos profesionalId={p.id} />}

      <Modal
        abierto={modal === 'editar'}
        onClose={() => setModal(null)}
        titulo={propio ? 'Editar mis datos de contacto' : `Editar a ${nombreCompleto(p)}`}
        tamano="xl"
        cerrarAlClickFuera={false}
      >
        <ProfesionalForm
          profesional={p}
          soloContacto={propio}
          onCancelar={() => setModal(null)}
          onGuardado={(nuevo) => {
            setData(nuevo);
            setModal(null);
          }}
        />
      </Modal>
      {modal === 'estado' && (
        <EstadoProfesionalDialog
          profesional={p}
          onClose={() => setModal(null)}
          onListo={(nuevo) => {
            setData(nuevo);
            setModal(null);
          }}
        />
      )}
    </>
  );
}
