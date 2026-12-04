import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, Lock, UserPlus, Users } from 'lucide-react';
import { fechaHora, formatearDni, nombreCompleto } from '../../lib/format';
import { useApi, useDebounce } from '../../hooks/useApi';
import { PageHeader, Card, Pagination } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { SearchInput, Select } from '../../components/ui/Form';
import { ActivoBadge, Avatar, Badge, Empty, ErrorState, SkeletonRows } from '../../components/ui/Feedback';

/** Listado y busqueda de pacientes (HU8). */
export default function Pacientes() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [busqueda, setBusqueda] = useState(params.get('q') ?? '');
  const [estado, setEstado] = useState('activo');
  const [obraSocial, setObraSocial] = useState('');
  const [pagina, setPagina] = useState(1);
  const q = useDebounce(busqueda.trim(), 300);

  const { data, cargando, error, recargar } = useApi('/pacientes', { q, estado, obra_social_id: obraSocial, page: pagina });
  const obras = useApi('/obras-sociales');
  const limitada = data?.vista_limitada;
  const items = data?.items ?? [];

  return (
    <>
      <PageHeader
        titulo="Pacientes"
        subtitulo={
          limitada
            ? 'Buscá pacientes para darles turno. Podés abrir la ficha de quienes atendés o registraste.'
            : 'Fichas de pacientes, cobertura médica e historial de turnos.'
        }
        acciones={
          <Button icon={UserPlus} to="/pacientes/nuevo">
            Registrar paciente
          </Button>
        }
      />

      <Card flush>
        <div className="toolbar">
          <SearchInput
            label="Buscar"
            value={busqueda}
            onChange={(v) => {
              setBusqueda(v);
              setPagina(1);
            }}
            placeholder={limitada ? 'Apellido, nombre o DNI' : 'Apellido, nombre, DNI u obra social'}
          />
          {!limitada && (
            <>
              <Select
                label="Obra social"
                placeholder="Todas"
                value={obraSocial}
                onChange={(e) => {
                  setObraSocial(e.target.value);
                  setPagina(1);
                }}
                opciones={(obras.data ?? []).map((o) => ({ valor: String(o.id), etiqueta: o.nombre }))}
              />
              <Select
                label="Estado"
                value={estado}
                onChange={(e) => {
                  setEstado(e.target.value);
                  setPagina(1);
                }}
                opciones={[
                  { valor: 'activo', etiqueta: 'Activos' },
                  { valor: 'inactivo', etiqueta: 'Dados de baja' },
                  { valor: 'todos', etiqueta: 'Todos' },
                ]}
              />
            </>
          )}
        </div>

        {cargando && !data ? (
          <SkeletonRows filas={7} columnas={5} />
        ) : error ? (
          <ErrorState error={error} onRetry={recargar} />
        ) : items.length === 0 ? (
          <Empty icono={Users} titulo="No se encontraron pacientes" texto="Revisá la búsqueda o registrá un paciente nuevo.">
            <Button icon={UserPlus} size="sm" to="/pacientes/nuevo">
              Registrar paciente
            </Button>
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Paciente</th>
                  <th>DNI</th>
                  {!limitada && (
                    <>
                      <th>Contacto</th>
                      <th>Obra social</th>
                      <th>Próximo turno</th>
                      <th>Estado</th>
                    </>
                  )}
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((p) => {
                  const accesible = !limitada || p.es_mio;
                  return (
                    <tr
                      key={p.id}
                      className={`${accesible ? 'is-clickable' : ''} ${p.activo ? '' : 'is-muted'}`}
                      onClick={() => accesible && navigate(`/pacientes/${p.id}`)}
                    >
                      <td>
                        <div className="person">
                          <Avatar nombre={nombreCompleto(p)} />
                          <div>
                            <div className="cell-main">
                              {p.apellido}, {p.nombre}
                            </div>
                            {!limitada && <div className="cell-sub">{p.edad} años</div>}
                            {limitada && p.es_mio && <div className="cell-sub">Tu paciente</div>}
                          </div>
                        </div>
                      </td>
                      <td className="mono">{formatearDni(p.dni)}</td>
                      {!limitada && (
                        <>
                          <td>
                            <div>{p.telefono}</div>
                            <div className="cell-sub">{p.email}</div>
                          </td>
                          <td>
                            {p.obras_sociales.length ? (
                              <div className="tags">
                                {p.obras_sociales.map((o) => (
                                  <span key={o.id} className="tag">
                                    {o.nombre}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <Badge tono="gray">Particular</Badge>
                            )}
                          </td>
                          <td className="nowrap text-sm">{p.proximo_turno ? fechaHora(p.proximo_turno).slice(0, 17) : <span className="muted">—</span>}</td>
                          <td>
                            <ActivoBadge activo={p.activo} etiquetaInactivo="Dado de baja" />
                          </td>
                        </>
                      )}
                      <td className="cell-actions">
                        {accesible ? (
                          <IconButton icon={Eye} label="Ver ficha" onClick={() => navigate(`/pacientes/${p.id}`)} />
                        ) : (
                          <span className="muted" title="Solo podés ver la ficha de tus pacientes">
                            <Lock size={15} />
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination pagina={pagina} total={data.total} porPagina={data.page_size} onChange={setPagina} />}
      </Card>
    </>
  );
}
