import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarPlus, ClipboardList, Download, Eye, Printer } from 'lucide-react';
import { api } from '../../lib/api';
import { LISTA_ESTADOS, ESTADOS } from '../../lib/estados';
import { descargarCsv, fechaCorta, formatearDni, hoyIso, inicioSemana, nombreCompleto, relativoDias, sumarDias } from '../../lib/format';
import { esProfesional, puede } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi, useDebounce } from '../../hooks/useApi';
import { PageHeader, Card, Pagination } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, SearchInput, Select } from '../../components/ui/Form';
import { Empty, ErrorState, EstadoBadge, SkeletonRows } from '../../components/ui/Feedback';
import TurnoDrawer from '../../components/turnos/TurnoDrawer';

const PRESETS = [
  { id: 'hoy', etiqueta: 'Hoy', rango: (h) => [h, h] },
  { id: 'manana', etiqueta: 'Mañana', rango: (h) => [sumarDias(h, 1), sumarDias(h, 1)] },
  { id: 'semana', etiqueta: 'Esta semana', rango: (h) => [inicioSemana(h), sumarDias(inicioSemana(h), 6)] },
  { id: 'proximos', etiqueta: 'Próximos 30 días', rango: (h) => [h, sumarDias(h, 30)] },
  { id: 'pasados', etiqueta: 'Últimos 30 días', rango: (h) => [sumarDias(h, -30), h] },
];

const COLUMNAS_CSV = [
  { titulo: 'Fecha', valor: (t) => fechaCorta(t.fecha) },
  { titulo: 'Hora', valor: (t) => `${t.hora_inicio} - ${t.hora_fin}` },
  { titulo: 'Paciente', valor: (t) => `${t.paciente.apellido}, ${t.paciente.nombre}` },
  { titulo: 'DNI', valor: (t) => t.paciente.dni },
  { titulo: 'Teléfono', valor: (t) => t.paciente.telefono },
  { titulo: 'Profesional', valor: (t) => nombreCompleto(t.profesional) },
  { titulo: 'Especialidad', valor: (t) => t.especialidad.nombre },
  { titulo: 'Consultorio', valor: (t) => t.consultorio.numero },
  { titulo: 'Estado', valor: (t) => ESTADOS[t.estado].etiqueta },
  { titulo: 'Motivo', valor: (t) => t.motivo_consulta },
];

/** Listado de turnos con filtros (HU20), impresion y exportacion (HU45). */
export default function ListadoTurnos() {
  const { user } = useAuth();
  const toast = useToast();
  const hoy = hoyIso();
  const filtrarProfesional = puede(user, 'turnos.filtrarProfesional');
  const [params] = useSearchParams();
  const [filtros, setFiltros] = useState(() => ({
    desde: params.get('desde') ?? hoy,
    hasta: params.get('hasta') ?? params.get('desde') ?? hoy,
    profesional_id: params.get('profesional_id') ?? '',
    especialidad_id: '',
    estado: params.get('estado') ?? '',
    paciente: params.get('paciente') ?? '',
  }));
  const [pagina, setPagina] = useState(1);
  const [turnoId, setTurnoId] = useState(null);
  const [exportando, setExportando] = useState(false);
  const paciente = useDebounce(filtros.paciente, 300);

  const { data, cargando, error, recargar } = useApi('/turnos', { ...filtros, paciente, page: pagina });
  const profesionales = useApi(filtrarProfesional ? '/profesionales/para-turnos' : null, null, { habilitado: filtrarProfesional });
  const especialidades = useApi('/especialidades');

  const cambiar = (campo, valor) => {
    setFiltros((f) => ({ ...f, [campo]: valor }));
    setPagina(1);
  };

  const presetActivo = PRESETS.find((p) => {
    const [d, h] = p.rango(hoy);
    return d === filtros.desde && h === filtros.hasta;
  })?.id;

  const todosLosResultados = async () => (await api.get('/turnos', { ...filtros, paciente, todos: 'true' })).items;

  const exportar = async () => {
    setExportando(true);
    try {
      const items = await todosLosResultados();
      descargarCsv(`turnos_${filtros.desde || 'todos'}_${filtros.hasta || ''}.csv`, COLUMNAS_CSV, items);
      toast.success('Listado exportado', `${items.length} turnos en formato CSV`);
    } catch (e) {
      toast.error('No se pudo exportar', e.message);
    } finally {
      setExportando(false);
    }
  };

  const items = data?.items ?? [];
  const nombreProfesional = (profesionales.data ?? []).find((p) => String(p.id) === filtros.profesional_id);
  const descripcionFiltros = [
    filtros.desde && `Desde ${fechaCorta(filtros.desde)}`,
    filtros.hasta && `hasta ${fechaCorta(filtros.hasta)}`,
    nombreProfesional && `Profesional: ${nombreCompleto(nombreProfesional)}`,
    esProfesional(user) && `Profesional: ${user.nombre_completo}`,
    filtros.estado && `Estado: ${ESTADOS[filtros.estado].etiqueta}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <PageHeader
        titulo={esProfesional(user) ? 'Mis turnos' : 'Turnos'}
        subtitulo="Buscá turnos por fecha, profesional, paciente o estado."
        acciones={
          <>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()} className="no-print">
              Imprimir
            </Button>
            <Button variant="secondary" icon={Download} onClick={exportar} cargando={exportando} className="no-print">
              Exportar CSV
            </Button>
            <Button icon={CalendarPlus} to="/turnos/nuevo" className="no-print">
              Nuevo turno
            </Button>
          </>
        }
      />

      <div className="print-only" style={{ marginBottom: '1rem' }}>
        <div className="row" style={{ gap: '0.75rem' }}>
          <img src="/LogoSinLetras.png" alt="" style={{ width: 40 }} />
          <div>
            <strong style={{ fontSize: '1.2rem' }}>Turnify · Listado de turnos</strong>
            <div className="text-sm">{descripcionFiltros}</div>
            <div className="text-xs muted">Impreso el {new Date().toLocaleString('es-AR')}</div>
          </div>
        </div>
      </div>

      <Card flush>
        <div className="no-print" style={{ padding: '1rem 1.25rem 0' }}>
          <div className="row">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn btn--sm ${presetActivo === p.id ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => {
                  const [desde, hasta] = p.rango(hoy);
                  setFiltros((f) => ({ ...f, desde, hasta }));
                  setPagina(1);
                }}
              >
                {p.etiqueta}
              </button>
            ))}
          </div>
        </div>
        <div className="toolbar no-print">
          <Input label="Desde" type="date" value={filtros.desde} onChange={(e) => cambiar('desde', e.target.value)} />
          <Input label="Hasta" type="date" value={filtros.hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
          {filtrarProfesional && (
            <Select
              label="Profesional"
              placeholder="Todos"
              value={filtros.profesional_id}
              onChange={(e) => cambiar('profesional_id', e.target.value)}
              opciones={(profesionales.data ?? []).map((p) => ({ valor: String(p.id), etiqueta: nombreCompleto(p) }))}
            />
          )}
          <Select
            label="Especialidad"
            placeholder="Todas"
            value={filtros.especialidad_id}
            onChange={(e) => cambiar('especialidad_id', e.target.value)}
            opciones={(especialidades.data ?? []).map((e) => ({ valor: String(e.id), etiqueta: e.nombre }))}
          />
          <Select
            label="Estado"
            placeholder="Todos"
            value={filtros.estado}
            onChange={(e) => cambiar('estado', e.target.value)}
            opciones={LISTA_ESTADOS.map((e) => ({ valor: e.valor, etiqueta: e.etiqueta }))}
          />
          <SearchInput label="Paciente" value={filtros.paciente} onChange={(v) => cambiar('paciente', v)} placeholder="Nombre o DNI" />
        </div>

        {cargando && !data ? (
          <SkeletonRows filas={6} columnas={6} />
        ) : error ? (
          <ErrorState error={error} onRetry={recargar} />
        ) : items.length === 0 ? (
          <Empty icono={ClipboardList} titulo="No hay turnos para los filtros elegidos" texto="Probá con otro rango de fechas o quitá algún filtro." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Hora</th>
                  <th>Paciente</th>
                  {!esProfesional(user) && <th>Profesional</th>}
                  <th>Especialidad</th>
                  <th>Cons.</th>
                  <th>Estado</th>
                  <th className="no-print" />
                </tr>
              </thead>
              <tbody>
                {items.map((t) => (
                  <tr key={t.id} className="is-clickable" onClick={() => setTurnoId(t.id)}>
                    <td className="nowrap">
                      <div className="cell-main">{relativoDias(t.fecha)}</div>
                      <div className="cell-sub">{fechaCorta(t.fecha)}</div>
                    </td>
                    <td className="nowrap mono">
                      {t.hora_inicio}
                      <span className="muted"> – {t.hora_fin}</span>
                    </td>
                    <td>
                      <div className="cell-main">
                        {t.paciente.apellido}, {t.paciente.nombre}
                      </div>
                      <div className="cell-sub">DNI {formatearDni(t.paciente.dni)}</div>
                    </td>
                    {!esProfesional(user) && <td>{nombreCompleto(t.profesional)}</td>}
                    <td>{t.especialidad.nombre}</td>
                    <td>{t.consultorio.numero}</td>
                    <td>
                      <EstadoBadge estado={t.estado} />
                    </td>
                    <td className="cell-actions no-print">
                      <IconButton icon={Eye} label="Ver detalle" onClick={() => setTurnoId(t.id)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination pagina={pagina} total={data.total} porPagina={data.page_size} onChange={setPagina} />}
      </Card>

      <TurnoDrawer turnoId={turnoId} onClose={() => setTurnoId(null)} onCambio={recargar} />
    </>
  );
}
