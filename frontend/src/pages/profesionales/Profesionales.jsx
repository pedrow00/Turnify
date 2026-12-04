import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Clock, Mail, Phone, Stethoscope, UserPlus } from 'lucide-react';
import { nombreCompleto } from '../../lib/format';
import { puede } from '../../lib/permisos';
import { useAuth } from '../../context/contexts';
import { useApi, useDebounce } from '../../hooks/useApi';
import { Card, PageHeader } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Button';
import { SearchInput, Select } from '../../components/ui/Form';
import { Avatar, Badge, Empty, ErrorState, Skeleton } from '../../components/ui/Feedback';

/** Listado de profesionales (HU2). */
export default function Profesionales() {
  const { user } = useAuth();
  const [busqueda, setBusqueda] = useState('');
  const [especialidad, setEspecialidad] = useState('');
  const [estado, setEstado] = useState('activo');
  const q = useDebounce(busqueda.trim(), 300);
  const { data, cargando, error, recargar } = useApi('/profesionales', { q, especialidad_id: especialidad, estado });
  const especialidades = useApi('/especialidades');

  return (
    <>
      <PageHeader
        titulo="Profesionales"
        subtitulo="Especialidades, consultorios y horarios de atención de cada profesional."
        acciones={
          puede(user, 'profesionales.crear') && (
            <Button icon={UserPlus} to="/profesionales/nuevo">
              Registrar profesional
            </Button>
          )
        }
      />

      <Card flush style={{ marginBottom: '1.25rem' }}>
        <div className="toolbar" style={{ borderBottom: 0 }}>
          <SearchInput label="Buscar" value={busqueda} onChange={setBusqueda} placeholder="Nombre o apellido" />
          <Select
            label="Especialidad"
            placeholder="Todas"
            value={especialidad}
            onChange={(e) => setEspecialidad(e.target.value)}
            opciones={(especialidades.data ?? []).map((e) => ({ valor: String(e.id), etiqueta: e.nombre }))}
          />
          <Select
            label="Estado"
            value={estado}
            onChange={(e) => setEstado(e.target.value)}
            opciones={[
              { valor: 'activo', etiqueta: 'Activos' },
              { valor: 'inhabilitado', etiqueta: 'Inhabilitados' },
              { valor: '', etiqueta: 'Todos' },
            ]}
          />
        </div>
      </Card>

      {error ? (
        <ErrorState error={error} onRetry={recargar} />
      ) : cargando && !data ? (
        <div className="grid grid--cards">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} alto={210} style={{ borderRadius: 14 }} />
          ))}
        </div>
      ) : !data.length ? (
        <Card>
          <Empty icono={Stethoscope} titulo="No se encontraron profesionales" texto="Probá con otra búsqueda o filtro." />
        </Card>
      ) : (
        <div className="grid grid--cards">
          {data.map((p) => (
            <Link key={p.id} to={`/profesionales/${p.id}`} className="card pro-card" style={{ opacity: p.activo ? 1 : 0.7 }}>
              <div className="person" style={{ alignItems: 'flex-start' }}>
                <Avatar nombre={nombreCompleto(p)} foto={p.foto_url} tamano="lg" />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-between" style={{ flexWrap: 'nowrap' }}>
                    <div className="cell-main" style={{ fontSize: 'var(--fs-lg)' }}>
                      {nombreCompleto(p)}
                    </div>
                    {!p.activo && <Badge tono="danger">Inhabilitado</Badge>}
                  </div>
                  <div className="text-sm" style={{ color: 'var(--brand-700)', fontWeight: 600 }}>
                    {p.especialidad_principal?.nombre}
                  </div>
                  <div className="tags" style={{ marginTop: '0.4rem' }}>
                    {p.especialidades
                      .filter((e) => !e.es_principal)
                      .map((e) => (
                        <span key={e.id} className="tag">
                          {e.nombre}
                        </span>
                      ))}
                  </div>
                </div>
              </div>
              <div className="pro-card__info">
                <span>
                  <Phone size={14} /> {p.telefono}
                </span>
                <span>
                  <Mail size={14} /> {p.email}
                </span>
                <span>
                  <Building2 size={14} /> {p.consultorios.map((c) => c.numero).join(', ') || 'Sin consultorio'}
                </span>
                <span>
                  <Clock size={14} /> {p.horarios.length ? `${p.horarios.length} franjas semanales · turnos de ${p.duracion_turno} min` : 'Sin horarios cargados'}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
