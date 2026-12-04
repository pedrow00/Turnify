import { useState } from 'react';
import { BarChart3, CalendarCheck2, CheckCircle2, Gauge, UserX } from 'lucide-react';
import { hoyIso, sumarDias } from '../../lib/format';
import { useApi } from '../../hooks/useApi';
import { Card, PageHeader, Stat } from '../../components/ui/Layout';
import { Input } from '../../components/ui/Form';
import { Badge, Empty, ErrorState, Skeleton } from '../../components/ui/Feedback';

const PRESETS = [
  { etiqueta: 'Últimos 7 días', dias: 7 },
  { etiqueta: 'Últimos 30 días', dias: 30 },
  { etiqueta: 'Últimos 90 días', dias: 90 },
];

function Barra({ valor, tono = 'var(--brand-500)' }) {
  return (
    <div className="row" style={{ flexWrap: 'nowrap', gap: '0.6rem' }}>
      <div className="bar grow" style={{ minWidth: 80 }}>
        <div className="bar__fill" style={{ width: `${Math.min(100, valor)}%`, background: tono }} />
      </div>
      <span className="mono text-sm" style={{ minWidth: 44, textAlign: 'right' }}>
        {valor}%
      </span>
    </div>
  );
}

/** Ocupacion y ausentismo por profesional y especialidad (HU48). */
export default function Reportes() {
  const hoy = hoyIso();
  const [rango, setRango] = useState({ desde: sumarDias(hoy, -29), hasta: hoy });
  const { data, cargando, error, recargar } = useApi('/dashboard/reportes', rango);

  return (
    <>
      <PageHeader titulo="Reportes" subtitulo="Ocupación de agendas y ausentismo por profesional y especialidad." />
      <Card style={{ marginBottom: '1.25rem' }}>
        <div className="row" style={{ alignItems: 'flex-end', gap: '0.75rem' }}>
          <Input label="Desde" type="date" value={rango.desde} max={rango.hasta} onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} />
          <Input label="Hasta" type="date" value={rango.hasta} min={rango.desde} onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} />
          {PRESETS.map((p) => (
            <button
              key={p.dias}
              type="button"
              className="btn btn--secondary btn--sm"
              style={{ marginBottom: 2 }}
              onClick={() => setRango({ desde: sumarDias(hoy, -(p.dias - 1)), hasta: hoy })}
            >
              {p.etiqueta}
            </button>
          ))}
        </div>
      </Card>

      {error ? (
        <ErrorState error={error} onRetry={recargar} />
      ) : cargando && !data ? (
        <Skeleton alto={300} />
      ) : (
        <div className="stack" style={{ gap: '1.25rem' }}>
          <div className="grid grid--4">
            <Stat icono={CalendarCheck2} etiqueta="Turnos dados" valor={data.totales.total} ayuda={`${data.totales.cancelados} cancelados`} />
            <Stat icono={CheckCircle2} tono="success" etiqueta="Atendidos" valor={data.totales.atendidos} />
            <Stat icono={UserX} tono="danger" etiqueta="Ausentismo" valor={`${data.totales.ausentismo}%`} ayuda={`${data.totales.ausentes} ausentes`} />
            <Stat icono={Gauge} tono="violet" etiqueta="Ocupación de agendas" valor={`${data.totales.ocupacion}%`} ayuda="Minutos con turno / disponibles" />
          </div>

          <Card titulo="Por profesional" flush>
            {!data.profesionales.length ? (
              <Empty icono={BarChart3} titulo="Sin datos en el período" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Profesional</th>
                      <th>Turnos</th>
                      <th>Atendidos</th>
                      <th>Ausentes</th>
                      <th>Cancelados</th>
                      <th style={{ minWidth: 180 }}>Ocupación</th>
                      <th style={{ minWidth: 180 }}>Ausentismo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.profesionales.map((p) => (
                      <tr key={p.id} className={p.activo ? '' : 'is-muted'}>
                        <td className="cell-main">
                          {p.nombre} {!p.activo && <Badge tono="gray">Inhabilitado</Badge>}
                        </td>
                        <td>{p.total}</td>
                        <td>{p.atendidos}</td>
                        <td>{p.ausentes}</td>
                        <td>{p.cancelados}</td>
                        <td>
                          <Barra valor={p.ocupacion} />
                        </td>
                        <td>
                          <Barra valor={p.ausentismo} tono="var(--danger-600)" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card titulo="Por especialidad" flush>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Especialidad</th>
                    <th>Turnos</th>
                    <th>Atendidos</th>
                    <th>Ausentes</th>
                    <th>Cancelados</th>
                    <th style={{ minWidth: 180 }}>Ausentismo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.especialidades.map((e) => (
                    <tr key={e.id}>
                      <td className="cell-main">{e.nombre}</td>
                      <td>{e.total}</td>
                      <td>{e.atendidos}</td>
                      <td>{e.ausentes}</td>
                      <td>{e.cancelados}</td>
                      <td>
                        <Barra valor={e.ausentismo} tono="var(--danger-600)" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
