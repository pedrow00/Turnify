import { useState } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { fechaLarga, hoyIso } from '../../lib/format';
import { useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Card, PageHeader } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Segmented } from '../../components/ui/Form';
import { Alert, Badge, Empty, ErrorState, SkeletonRows } from '../../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../../components/ui/Overlay';
import TurnosAfectados from '../../components/profesionales/TurnosAfectados';

/** Feriados y dias de cierre de la clinica (HU41). */
export default function Feriados() {
  const toast = useToast();
  const [vista, setVista] = useState('proximos');
  const { data, cargando, error, recargar } = useApi('/feriados', vista === 'proximos' ? { desde: hoyIso() } : {});
  const [alta, setAlta] = useState(false);
  const [afectados, setAfectados] = useState(null);
  const [borrar, setBorrar] = useState(null);
  const [borrando, setBorrando] = useState(false);
  const form = useForm(
    { fecha: '', descripcion: '' },
    { validar: (v) => ({ fecha: !v.fecha && 'Elegí la fecha', descripcion: !v.descripcion.trim() && 'Ingresá una descripción' }) }
  );

  const guardar = async () => {
    const r = await form.enviar((v) => api.post('/feriados', v));
    if (r.ok) {
      toast.success('Feriado registrado');
      setAlta(false);
      form.setValores({ fecha: '', descripcion: '' });
      if (r.data.turnos_afectados.length) setAfectados(r.data);
      recargar();
    }
  };

  const eliminar = async () => {
    setBorrando(true);
    try {
      await api.del(`/feriados/${borrar.id}`);
      toast.success('Feriado eliminado', 'Ese día vuelve a tener disponibilidad.');
      setBorrar(null);
      recargar();
    } catch (e) {
      toast.error('No se pudo eliminar', e.message);
    } finally {
      setBorrando(false);
    }
  };

  return (
    <>
      <PageHeader
        titulo="Feriados y días no laborables"
        subtitulo="En estos días no se ofrecen turnos y la agenda los muestra marcados."
        acciones={
          <Button icon={Plus} onClick={() => setAlta(true)}>
            Agregar feriado
          </Button>
        }
      />
      {afectados && (
        <div style={{ marginBottom: '1.25rem' }}>
          <TurnosAfectados titulo={`Hay ${afectados.turnos_afectados.length} turnos activos el ${fechaLarga(afectados.feriado.fecha)}`} turnos={afectados.turnos_afectados}>
            Reprogramalos o cancelalos desde la agenda.{' '}
            <Button variant="ghost" size="sm" to={`/agenda?fecha=${afectados.feriado.fecha}`}>
              Ir a la agenda
            </Button>
          </TurnosAfectados>
        </div>
      )}
      <Card flush>
        <div className="toolbar">
          <Segmented
            opciones={[
              { valor: 'proximos', etiqueta: 'Próximos' },
              { valor: 'todos', etiqueta: 'Todos' },
            ]}
            valor={vista}
            onChange={setVista}
          />
        </div>
        {cargando && !data ? (
          <SkeletonRows filas={5} columnas={3} />
        ) : error ? (
          <ErrorState error={error} onRetry={recargar} />
        ) : !data.length ? (
          <Empty icono={CalendarOff} titulo="No hay feriados cargados" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Descripción</th>
                  <th />
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((f) => (
                  <tr key={f.id} className={f.futuro ? '' : 'is-muted'}>
                    <td className="cell-main">
                      {fechaLarga(f.fecha)}
                    </td>
                    <td>{f.descripcion}</td>
                    <td>{f.fecha === hoyIso() ? <Badge tono="warning">Hoy</Badge> : !f.futuro && <Badge tono="gray">Pasado</Badge>}</td>
                    <td className="cell-actions">
                      {f.futuro && <IconButton icon={Trash2} label="Eliminar" onClick={() => setBorrar(f)} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        abierto={alta}
        onClose={() => setAlta(false)}
        titulo="Agregar feriado o día de cierre"
        tamano="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAlta(false)}>
              Cancelar
            </Button>
            <Button onClick={guardar} cargando={form.enviando}>
              Guardar
            </Button>
          </>
        }
      >
        <div className="stack">
          {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
          <Input label="Fecha" type="date" requerido {...form.campo('fecha')} />
          <Input label="Descripción" requerido placeholder="Ej: Día del Trabajador" maxLength={150} {...form.campo('descripcion')} />
        </div>
      </Modal>
      <ConfirmDialog
        abierto={Boolean(borrar)}
        onClose={() => setBorrar(null)}
        onConfirm={eliminar}
        cargando={borrando}
        titulo="¿Eliminar el feriado?"
        textoConfirmar="Eliminar"
      >
        {borrar && `${fechaLarga(borrar.fecha)} vuelve a tener horarios disponibles.`}
      </ConfirmDialog>
    </>
  );
}
