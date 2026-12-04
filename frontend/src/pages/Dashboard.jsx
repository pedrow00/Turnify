import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  PhoneCall,
  Stethoscope,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { useAuth } from '../context/contexts';
import { useApi } from '../hooks/useApi';
import { diaSemanaCorto, fechaLarga, hoyIso, nombreCompleto, relativoDias, sumarDias } from '../lib/format';
import { esProfesional } from '../lib/permisos';
import { Card, PageHeader, Stat } from '../components/ui/Layout';
import { Button } from '../components/ui/Button';
import { Empty, ErrorState, EstadoBadge, Skeleton } from '../components/ui/Feedback';
import TurnoDrawer from '../components/turnos/TurnoDrawer';

const saludo = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Buen día';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
};

function GraficoSemana({ dias }) {
  const max = Math.max(1, ...dias.map((d) => d.turnos));
  const hoy = hoyIso();
  return (
    <div className="chart-week">
      {dias.map((d) => (
        <div key={d.fecha} className="chart-week__col" title={`${d.turnos} turnos`}>
          <span className="chart-week__value">{d.turnos}</span>
          <div
            className={`chart-week__bar ${d.fecha === hoy ? 'is-today' : ''}`}
            style={{ height: `${Math.max(4, (d.turnos / max) * 120)}px` }}
          />
          <span className="chart-week__label">{diaSemanaCorto(d.fecha)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, cargando, error, recargar } = useApi('/dashboard/resumen');
  const [turnoId, setTurnoId] = useState(null);
  const prof = esProfesional(user);

  if (error) return <ErrorState error={error} onRetry={recargar} />;

  const accesos = [
    { to: '/turnos/nuevo', icono: CalendarPlus, titulo: 'Nuevo turno', texto: 'Buscá un horario libre' },
    { to: '/agenda', icono: CalendarDays, titulo: prof ? 'Mi agenda' : 'Agenda', texto: 'Vista diaria y semanal' },
    { to: '/pacientes/nuevo', icono: UserPlus, titulo: 'Registrar paciente', texto: 'Alta con obra social' },
    prof
      ? { to: '/horarios', icono: CalendarClock, titulo: 'Mis horarios', texto: 'Franjas y ausencias' }
      : { to: '/profesionales', icono: Stethoscope, titulo: 'Profesionales', texto: 'Fichas y horarios' },
  ];

  return (
    <>
      <PageHeader
        titulo={`${saludo()}, ${user.nombre}`}
        subtitulo={prof ? 'Este es el resumen de tu agenda.' : 'Este es el resumen de la actividad de la clínica.'}
        acciones={
          <Button icon={CalendarPlus} to="/turnos/nuevo">
            Nuevo turno
          </Button>
        }
      />

      <div className="grid grid--4" style={{ marginBottom: '1.25rem' }}>
        {cargando && !data ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} alto={96} style={{ borderRadius: 14 }} />)
        ) : (
          <>
            <Stat
              icono={CalendarCheck2}
              tono="brand"
              etiqueta="Turnos de hoy"
              valor={data.hoy.total}
              ayuda={`${data.hoy.confirmados} confirmados · ${data.hoy.pendientes} pendientes`}
            />
            <Stat
              icono={PhoneCall}
              tono="warning"
              etiqueta="Por confirmar mañana"
              valor={data.manana_pendientes}
              ayuda={data.manana_pendientes ? 'Pacientes para llamar' : 'Todo confirmado'}
            />
            <Stat
              icono={CheckCircle2}
              tono="success"
              etiqueta="Atendidos esta semana"
              valor={data.semana.atendidos}
              ayuda={`${data.semana.activos} turnos activos por delante`}
            />
            <Stat
              icono={UserX}
              tono="danger"
              etiqueta="Ausentes esta semana"
              valor={data.semana.ausentes}
              ayuda={`${data.semana.cancelados} cancelados`}
            />
          </>
        )}
      </div>

      <div className="grid grid--sidebar">
        <div className="stack" style={{ gap: '1.25rem' }}>
          <Card
            titulo="Próximos turnos"
            subtitulo="Pendientes y confirmados de los próximos días"
            flush
            acciones={
              <Link to="/turnos" className="text-sm">
                Ver todos
              </Link>
            }
          >
            {cargando && !data ? (
              <div style={{ padding: '1rem' }} className="stack-sm">
                <Skeleton alto={52} />
                <Skeleton alto={52} />
                <Skeleton alto={52} />
              </div>
            ) : data.proximos.length === 0 ? (
              <Empty icono={CalendarDays} titulo="No hay turnos próximos" texto="Cuando se registren turnos aparecerán acá." />
            ) : (
              <ul className="agenda-list">
                {data.proximos.map((t) => (
                  <li key={t.id} className="agenda-item" onClick={() => setTurnoId(t.id)}>
                    <div className="agenda-item__time">
                      <strong>{t.hora_inicio}</strong>
                      <span>{relativoDias(t.fecha)}</span>
                    </div>
                    <div className="grow">
                      <div className="cell-main">{nombreCompleto(t.paciente)}</div>
                      <div className="cell-sub">
                        {t.especialidad.nombre}
                        {!prof && ` · ${nombreCompleto(t.profesional)}`} · Consultorio {t.consultorio.numero}
                      </div>
                    </div>
                    <EstadoBadge estado={t.estado} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card titulo="Actividad de la semana" subtitulo="Turnos no cancelados por día">
            {cargando && !data ? <Skeleton alto={170} /> : <GraficoSemana dias={data.semana.por_dia} />}
          </Card>
        </div>

        <div className="stack" style={{ gap: '1.25rem' }}>
          <Card titulo="Accesos rápidos">
            <div className="stack-sm">
              {accesos.map(({ to, icono: Icono, titulo, texto }) => (
                <Link key={to} to={to} className="choice" style={{ textDecoration: 'none', alignItems: 'center' }}>
                  <span className="stat__icon tone-brand" style={{ width: 38, height: 38 }}>
                    <Icono size={18} />
                  </span>
                  <span>
                    <span className="choice__title" style={{ display: 'block' }}>
                      {titulo}
                    </span>
                    <span className="choice__meta">{texto}</span>
                  </span>
                </Link>
              ))}
            </div>
          </Card>

          {data?.totales && (
            <Card titulo="La clínica hoy">
              <div className="stack-sm">
                {[
                  { icono: Users, etiqueta: 'Pacientes activos', valor: data.totales.pacientes, to: '/pacientes' },
                  { icono: Stethoscope, etiqueta: 'Profesionales activos', valor: data.totales.profesionales, to: '/profesionales' },
                  { icono: Building2, etiqueta: 'Consultorios', valor: data.totales.consultorios, to: '/consultorios' },
                  { icono: Clock3, etiqueta: 'Especialidades', valor: data.totales.especialidades, to: '/especialidades' },
                ].map(({ icono: Icono, etiqueta, valor, to }) => (
                  <Link key={etiqueta} to={to} className="info-row" style={{ color: 'inherit', textDecoration: 'none' }}>
                    <Icono size={18} />
                    <span className="grow">{etiqueta}</span>
                    <strong>{valor}</strong>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {data && (
            <Card titulo="Mañana" subtitulo={fechaLarga(sumarDias(hoyIso(), 1))}>
              {data.manana_pendientes > 0 ? (
                <div className="stack-sm">
                  <p className="text-sm">
                    Hay <strong>{data.manana_pendientes}</strong> turnos pendientes de confirmar.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={PhoneCall}
                    to={`/turnos?desde=${sumarDias(hoyIso(), 1)}&estado=pendiente`}
                  >
                    Ver turnos para confirmar
                  </Button>
                </div>
              ) : (
                <p className="text-sm muted">No hay turnos pendientes de confirmar para mañana.</p>
              )}
            </Card>
          )}
        </div>
      </div>

      <TurnoDrawer turnoId={turnoId} onClose={() => setTurnoId(null)} onCambio={recargar} />
    </>
  );
}
