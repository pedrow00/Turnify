import { useNavigate } from 'react-router-dom';
import { Card, PageHeader } from '../../components/ui/Layout';
import ProfesionalForm from '../../components/profesionales/ProfesionalForm';

/** Alta de profesional con su usuario (HU1). */
export default function NuevoProfesional() {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader
        titulo="Registrar profesional"
        subtitulo="Se crean la ficha y el usuario de acceso en un solo paso. Los horarios se cargan después."
        migas={[{ etiqueta: 'Profesionales', to: '/profesionales' }, { etiqueta: 'Nuevo' }]}
      />
      <Card>
        <ProfesionalForm onCancelar={() => navigate('/profesionales')} onGuardado={(p) => navigate(`/profesionales/${p.id}`)} />
      </Card>
    </>
  );
}
