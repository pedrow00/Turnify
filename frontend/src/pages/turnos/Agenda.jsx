import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import esLocale from '@fullcalendar/core/locales/es';
import { CalendarPlus, RefreshCw } from 'lucide-react';
import { useAuth, useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { ESTADOS, LISTA_ESTADOS } from '../../lib/estados';
import { hoyIso, nombreCompleto, sumarDias } from '../../lib/format';
import { esProfesional, puede } from '../../lib/permisos';
import { PageHeader, Card } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Form';
import TurnoDrawer from '../../components/turnos/TurnoDrawer';
import '../../styles/calendar.css';

const aIsoLocal = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const horaDe = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/**
 * Agenda en calendario (HU24, HU25). Muestra turnos por estado, horarios
 * libres, feriados e indisponibilidades. Clic en un turno abre su detalle;
 * clic en un horario libre abre el alta con todo precargado.
 */
export default function Agenda() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const calendario = useRef(null);
  const filtrarProfesional = puede(user, 'turnos.filtrarProfesional');

  const [rango, setRango] = useState(null);
  const [seleccionados, setSeleccionados] = useState([]);
  const [mostrarCancelados, setMostrarCancelados] = useState(false);
  const [mostrarLibres, setMostrarLibres] = useState(true);
  const turnoAbierto = params.get('turno');

  const profesionales = useApi(filtrarProfesional ? '/profesionales/para-turnos' : null, null, { habilitado: filtrarProfesional });
  const turnos = useApi(
    rango ? '/turnos' : null,
    rango ? { desde: rango.desde, hasta: rango.hasta, todos: 'true' } : null,
    { habilitado: Boolean(rango) }
  );

  // Los horarios libres se piden para el profesional propio o para hasta 4
  // profesionales elegidos (con mas, el calendario se vuelve ilegible).
  const idsLibres = esProfesional(user) ? [user.profesional_id] : seleccionados.slice(0, 4);
  const agenda = useApi(
    rango && (idsLibres.length || !filtrarProfesional) ? '/agenda/rango' : null,
    rango ? { desde: rango.desde, hasta: rango.hasta, profesional_ids: idsLibres } : null,
    { habilitado: Boolean(rango) }
  );
  const feriados = useApi(rango ? '/feriados' : null, rango ? { desde: rango.desde, hasta: rango.hasta } : null, {
    habilitado: Boolean(rango),
  });

  const eventos = useMemo(() => {
    const lista = [];
    for (const t of turnos.data?.items ?? []) {
      if (!mostrarCancelados && t.estado === 'cancelado') continue;
      if (seleccionados.length && !seleccionados.includes(t.profesional_id)) continue;
      const e = ESTADOS[t.estado];
      lista.push({
        id: String(t.id),
        title: nombreCompleto(t.paciente),
        start: `${t.fecha}T${t.hora_inicio}`,
        end: `${t.fecha}T${t.hora_fin}`,
        backgroundColor: e.fondo,
        borderColor: e.color,
        textColor: '#141a24',
        classNames: [`ev-${t.estado}`],
        extendedProps: { turno: t },
      });
    }
    if (mostrarLibres) {
      for (const l of agenda.data?.libres ?? []) {
        lista.push({
          start: `${l.fecha}T${l.hora_inicio}`,
          end: `${l.fecha}T${l.hora_fin}`,
          display: 'background',
          classNames: ['bg-libre'],
          extendedProps: { libre: l },
        });
      }
    }
    for (const b of agenda.data?.bloqueos ?? []) {
      if (b.tipo !== 'indisponibilidad') continue;
      lista.push({
        title: b.motivo,
        start: b.hora_inicio ? `${b.fecha}T${b.hora_inicio}` : b.fecha,
        end: b.hora_fin ? `${b.fecha}T${b.hora_fin}` : sumarDias(b.fecha, 1),
        allDay: !b.hora_inicio,
        display: b.hora_inicio ? 'background' : 'block',
        classNames: ['ev-bloqueo'],
      });
    }
    for (const f of feriados.data ?? []) {
      lista.push({
        title: `Feriado: ${f.descripcion}`,
        start: f.fecha,
        allDay: true,
        classNames: ['ev-feriado'],
      });
      lista.push({ start: f.fecha, end: sumarDias(f.fecha, 1), display: 'background', classNames: ['bg-feriado'] });
    }
    return lista;
  }, [turnos.data, agenda.data, feriados.data, seleccionados, mostrarCancelados, mostrarLibres]);

  const cambioRango = useCallback((info) => {
    const desde = aIsoLocal(info.start);
    const hasta = sumarDias(aIsoLocal(info.end), -1);
    setRango((r) => (r?.desde === desde && r?.hasta === hasta ? r : { desde, hasta }));
  }, []);

  const recargar = () => {
    turnos.recargar();
    agenda.recargar();
  };

  const abrirTurno = (id) => {
    const p = new URLSearchParams(params);
    if (id) p.set('turno', id);
    else p.delete('turno');
    setParams(p, { replace: true });
  };

  const clicFecha = (info) => {
    if (info.allDay) return;
    const fecha = aIsoLocal(info.date);
    const hora = horaDe(info.date);
    const libre = (agenda.data?.libres ?? []).find(
      (l) => l.fecha === fecha && l.hora_inicio <= hora && hora < l.hora_fin
    );
    if (!libre) {
      if (filtrarProfesional && !seleccionados.length) {
        toast.info('Elegí un profesional', 'Marcá uno o más profesionales para ver y elegir sus horarios libres.');
      } else {
        toast.info('Horario no disponible', 'Hacé clic en una franja libre (sombreada en verde).');
      }
      return;
    }
    navigate(`/turnos/nuevo?profesional_id=${libre.profesional_id}&fecha=${libre.fecha}&hora=${libre.hora_inicio}`);
  };

  const contenidoEvento = (arg) => {
    const t = arg.event.extendedProps.turno;
    if (!t) return <div className="fc-ev-text">{arg.event.title}</div>;
    const multiples = !esProfesional(user) && seleccionados.length !== 1;
    const minutos = (arg.event.end - arg.event.start) / 60000;
    if (arg.view.type.startsWith('timeGrid') && minutos <= 20) {
      // Turnos cortos: hora y paciente en una sola linea para que se lean.
      return (
        <div className="fc-ev fc-ev--linea" title={`${t.hora_inicio} ${arg.event.title}`}>
          <span className="fc-ev__dot" style={{ background: ESTADOS[t.estado].color }} />
          <span className="fc-ev__time">{t.hora_inicio}</span>
          <span className="fc-ev__title">{t.paciente.apellido}</span>
        </div>
      );
    }
    return (
      <div className="fc-ev">
        <div className="fc-ev__head">
          <span className="fc-ev__time">{t.hora_inicio}</span>
          <span className="fc-ev__dot" style={{ background: ESTADOS[t.estado].color }} />
        </div>
        <div className="fc-ev__title">{arg.event.title}</div>
        <div className="fc-ev__meta">
          {multiples ? `${nombreCompleto(t.profesional)} · ` : ''}C. {t.consultorio.numero}
        </div>
      </div>
    );
  };

  const toggleProfesional = (id) =>
    setSeleccionados((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <PageHeader
        titulo={esProfesional(user) ? 'Mi agenda' : 'Agenda'}
        subtitulo="Turnos por estado y horarios libres. Hacé clic en un horario libre para dar un turno."
        acciones={
          <>
            <IconButton icon={RefreshCw} label="Actualizar" variant="secondary" size="md" onClick={recargar} />
            <Button icon={CalendarPlus} to="/turnos/nuevo">
              Nuevo turno
            </Button>
          </>
        }
      />

      <div className="agenda-layout">
        <aside className="stack">
          {filtrarProfesional && (
            <Card titulo="Profesionales" subtitulo="Elegí hasta 4 para ver sus horarios libres">
              <div className="stack-sm">
                {(profesionales.data ?? []).map((p) => (
                  <Checkbox
                    key={p.id}
                    label={nombreCompleto(p)}
                    checked={seleccionados.includes(p.id)}
                    onChange={() => toggleProfesional(p.id)}
                  />
                ))}
                {seleccionados.length > 0 && (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSeleccionados([])}>
                    Ver todos
                  </button>
                )}
              </div>
            </Card>
          )}
          <Card titulo="Mostrar">
            <div className="stack-sm">
              <Checkbox label="Horarios libres" checked={mostrarLibres} onChange={(e) => setMostrarLibres(e.target.checked)} />
              <Checkbox label="Turnos cancelados" checked={mostrarCancelados} onChange={(e) => setMostrarCancelados(e.target.checked)} />
            </div>
            <div className="stack-sm" style={{ marginTop: '1rem' }}>
              {LISTA_ESTADOS.map((e) => (
                <span key={e.valor} className="row text-sm">
                  <i className="agenda-dot" style={{ background: e.color }} /> {e.etiqueta}
                </span>
              ))}
              <span className="row text-sm">
                <i className="agenda-dot agenda-dot--libre" /> Horario libre
              </span>
              <span className="row text-sm">
                <i className="agenda-dot agenda-dot--bloqueo" /> Feriado / no disponible
              </span>
            </div>
          </Card>
        </aside>

        <Card className="calendar-card">
          <FullCalendar
            ref={calendario}
            plugins={[timeGridPlugin, dayGridPlugin, listPlugin, interactionPlugin]}
            locale={esLocale}
            initialView={window.innerWidth < 700 ? 'listWeek' : esProfesional(user) ? 'timeGridWeek' : 'timeGridDay'}
            initialDate={params.get('fecha') ?? hoyIso()}
            headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridDay,timeGridWeek,dayGridMonth,listWeek' }}
            buttonText={{ today: 'Hoy', day: 'Día', week: 'Semana', month: 'Mes', list: 'Lista' }}
            hiddenDays={[0]}
            slotMinTime="07:00:00"
            slotMaxTime="21:00:00"
            slotDuration="00:15:00"
            slotLabelInterval="01:00"
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            allDaySlot
            allDayText="Día"
            nowIndicator
            height="auto"
            expandRows
            dayMaxEvents={4}
            events={eventos}
            datesSet={cambioRango}
            eventClick={(info) => {
              const t = info.event.extendedProps.turno;
              if (t) abrirTurno(String(t.id));
            }}
            dateClick={clicFecha}
            eventContent={contenidoEvento}
            noEventsText="No hay turnos en este período"
          />
        </Card>
      </div>

      <TurnoDrawer turnoId={turnoAbierto} onClose={() => abrirTurno(null)} onCambio={recargar} />
    </>
  );
}
