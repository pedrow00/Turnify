import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Stethoscope } from 'lucide-react';
import { nombreCompleto } from '../../lib/format';
import { esProfesional } from '../../lib/permisos';
import { useAuth } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { Card, PageHeader } from '../../components/ui/Layout';
import { Select } from '../../components/ui/Form';
import { Empty } from '../../components/ui/Feedback';
import HorariosEditor from '../../components/profesionales/HorariosEditor';
import IndisponibilidadesPanel from '../../components/profesionales/IndisponibilidadesPanel';

/**
 * Horarios y periodos sin atencion (HU15-HU18, HU37, HU40). El profesional
 * gestiona los suyos; administracion y secretaria eligen primero el
 * profesional (HU15 criterio 7).
 */
export default function Horarios() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const propio = esProfesional(user);
  const [elegido, setElegido] = useState(params.get('profesional_id') ?? '');
  const profesionales = useApi(propio ? null : '/profesionales', { estado: 'activo' }, { habilitado: !propio });
  const profesionalId = propio ? user.profesional_id : Number(elegido) || null;

  return (
    <>
      <PageHeader
        titulo={propio ? 'Mis horarios' : 'Horarios y ausencias'}
        subtitulo="Franjas de atención semanales, duración de los turnos y períodos sin atención."
      />
      {!propio && (
        <Card style={{ marginBottom: '1.25rem' }}>
          <Select
            label="Profesional"
            placeholder="Elegí un profesional"
            value={elegido}
            onChange={(e) => {
              setElegido(e.target.value);
              setParams(e.target.value ? { profesional_id: e.target.value } : {}, { replace: true });
            }}
            opciones={(profesionales.data ?? []).map((p) => ({
              valor: String(p.id),
              etiqueta: `${nombreCompleto(p)} · ${p.especialidad_principal?.nombre ?? ''}`,
            }))}
            style={{ maxWidth: 420 }}
          />
        </Card>
      )}
      {profesionalId ? (
        <div className="stack" style={{ gap: '1.25rem' }} key={profesionalId}>
          <HorariosEditor profesionalId={profesionalId} />
          <IndisponibilidadesPanel profesionalId={profesionalId} />
        </div>
      ) : (
        <Card>
          <Empty icono={Stethoscope} titulo="Elegí un profesional" texto="Vas a ver y poder editar sus franjas de atención y sus ausencias." />
        </Card>
      )}
    </>
  );
}
