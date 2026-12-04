import { useNavigate } from 'react-router-dom';
import { Card, PageHeader } from '../../components/ui/Layout';
import PacienteForm from '../../components/pacientes/PacienteForm';

/** Alta de paciente (HU7). */
export default function NuevoPaciente() {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader
        titulo="Registrar paciente"
        subtitulo="Los campos marcados con * son obligatorios."
        migas={[{ etiqueta: 'Pacientes', to: '/pacientes' }, { etiqueta: 'Nuevo' }]}
      />
      <Card>
        <PacienteForm onCancelar={() => navigate('/pacientes')} onGuardado={(p) => navigate(`/pacientes/${p.id}`)} />
      </Card>
    </>
  );
}
