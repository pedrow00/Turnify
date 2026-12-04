import { Link } from 'react-router-dom';
import { HeartHandshake, MapPin, Plus, Save, Trash2, UserRound } from 'lucide-react';
import { api } from '../../lib/api';
import { hoyIso, soloDigitos } from '../../lib/format';
import { puede } from '../../lib/permisos';
import { useAuth, useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { useGeoref } from '../../hooks/useGeoref';
import { Button, IconButton } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Form';
import { Alert } from '../ui/Feedback';

const VACIO = {
  nombre: '',
  apellido: '',
  dni: '',
  fecha_nacimiento: '',
  sexo: '',
  email: '',
  telefono: '',
  provincia_id: '',
  provincia_nombre: '',
  localidad_id: '',
  localidad_nombre: '',
  calle: '',
  numero: '',
  piso: '',
  dpto: '',
  codigo_postal: '',
  observaciones: '',
  obras_sociales: [],
};

const NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]{2,100}$/;

const validar = (v) => ({
  nombre: !NOMBRE.test(v.nombre.trim()) && 'Ingresá un nombre válido (solo letras)',
  apellido: !NOMBRE.test(v.apellido.trim()) && 'Ingresá un apellido válido (solo letras)',
  dni: !/^\d{7,8}$/.test(soloDigitos(v.dni)) && 'El DNI debe tener 7 u 8 dígitos',
  fecha_nacimiento:
    (!v.fecha_nacimiento && 'Ingresá la fecha de nacimiento') ||
    (v.fecha_nacimiento > hoyIso() && 'Fecha de nacimiento inválida'),
  email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim()) && 'Ingresá un email válido',
  telefono: !/^\d{8,15}$/.test(soloDigitos(v.telefono)) && 'Entre 8 y 15 dígitos',
  provincia_id: !v.provincia_nombre && 'Elegí la provincia',
  localidad_id: !v.localidad_nombre && 'Elegí la localidad',
});

const desdePaciente = (p) =>
  p
    ? {
        ...VACIO,
        ...Object.fromEntries(Object.keys(VACIO).map((k) => [k, p[k] ?? VACIO[k]])),
        obras_sociales: (p.obras_sociales ?? []).map((o) => ({ obra_social_id: String(o.id), numero_afiliado: o.numero_afiliado ?? '' })),
      }
    : VACIO;

/**
 * Alta y modificacion de paciente (HU7, HU9). Se usa como pantalla y tambien
 * dentro del alta de turno para registrar un paciente sin salir (HU8 criterio 4).
 */
export default function PacienteForm({ paciente, onGuardado, onCancelar, compacto = false }) {
  const { user } = useAuth();
  const toast = useToast();
  const editando = Boolean(paciente);
  const form = useForm(desdePaciente(paciente), { validar });
  const { valores: v, set } = form;
  const geo = useGeoref(v.provincia_id && !String(v.provincia_id).startsWith('manual') ? v.provincia_id : null);
  const obras = useApi('/obras-sociales', { activo: 'true' });
  const dniBloqueado = editando && !puede(user, 'pacientes.corregirDni');

  const guardar = async (e) => {
    e.preventDefault();
    const r = await form.enviar((valores) => {
      const cuerpo = {
        ...valores,
        dni: soloDigitos(valores.dni),
        telefono: soloDigitos(valores.telefono),
        obras_sociales: valores.obras_sociales
          .filter((o) => o.obra_social_id)
          .map((o) => ({ obra_social_id: Number(o.obra_social_id), numero_afiliado: o.numero_afiliado })),
      };
      return editando ? api.put(`/pacientes/${paciente.id}`, cuerpo) : api.post('/pacientes', cuerpo);
    });
    if (r.ok) {
      toast.success(editando ? 'Paciente actualizado' : 'Paciente registrado');
      onGuardado?.(r.data);
    }
  };

  const cambiarProvincia = (id) => {
    const prov = geo.provincias.find((p) => p.id === id);
    form.setValores((x) => ({ ...x, provincia_id: id, provincia_nombre: prov?.nombre ?? '', localidad_id: '', localidad_nombre: '' }));
    form.setErrores((e) => ({ ...e, provincia_id: undefined }));
  };

  const cambiarLocalidad = (id) => {
    const loc = geo.localidades.find((l) => l.id === id);
    form.setValores((x) => ({ ...x, localidad_id: id, localidad_nombre: loc?.nombre ?? '' }));
    form.setErrores((e) => ({ ...e, localidad_id: undefined }));
  };

  const setObra = (i, campo, valor) =>
    set(
      'obras_sociales',
      v.obras_sociales.map((o, j) => (j === i ? { ...o, [campo]: valor } : o))
    );

  const pacienteExistenteId = form.ultimoError?.data?.paciente_id;

  return (
    <form onSubmit={guardar} noValidate>
      {form.errorGeneral && (
        <Alert tipo={pacienteExistenteId ? 'warning' : 'danger'} titulo="No se pudo guardar">
          {form.errorGeneral}
          {pacienteExistenteId && (
            <>
              {' '}
              <Link to={`/pacientes/${pacienteExistenteId}`}>Ver su ficha</Link>
            </>
          )}
        </Alert>
      )}

      <div className="form-section" style={{ marginTop: form.errorGeneral ? '1rem' : 0 }}>
        <h3 className="form-section__title">
          <UserRound size={18} /> Datos personales
        </h3>
        <div className={`form-grid ${compacto ? '' : 'form-grid--3'}`}>
          <Input label="Nombre" requerido autoFocus={!editando} {...form.campo('nombre')} />
          <Input label="Apellido" requerido {...form.campo('apellido')} />
          <Input
            label="DNI"
            requerido
            inputMode="numeric"
            disabled={dniBloqueado}
            hint={dniBloqueado ? 'Solo el administrador puede corregirlo' : 'Sin puntos'}
            {...form.campo('dni')}
          />
          <Input label="Fecha de nacimiento" requerido type="date" max={hoyIso()} {...form.campo('fecha_nacimiento')} />
          <Select
            label="Sexo"
            placeholder="Sin especificar"
            opciones={['Femenino', 'Masculino', 'X'].map((s) => ({ valor: s, etiqueta: s }))}
            {...form.campo('sexo')}
          />
        </div>
      </div>

      <div className="form-section">
        <h3 className="form-section__title">
          <MapPin size={18} /> Contacto y domicilio
        </h3>
        <div className={`form-grid ${compacto ? '' : 'form-grid--3'}`}>
          <Input label="Teléfono" requerido inputMode="tel" placeholder="Ej: 3515551234" {...form.campo('telefono')} />
          <Input label="Email" requerido type="email" {...form.campo('email')} />
          {geo.manual ? (
            <>
              <Input
                label="Provincia"
                requerido
                value={v.provincia_nombre}
                error={form.errores.provincia_id}
                onChange={(e) => form.setValores((x) => ({ ...x, provincia_nombre: e.target.value, provincia_id: 'manual' }))}
              />
              <Input
                label="Localidad"
                requerido
                value={v.localidad_nombre}
                error={form.errores.localidad_id}
                onChange={(e) => form.setValores((x) => ({ ...x, localidad_nombre: e.target.value, localidad_id: 'manual' }))}
              />
            </>
          ) : (
            <>
              <Select
                label="Provincia"
                requerido
                placeholder={geo.provincias.length ? 'Elegí la provincia' : 'Cargando…'}
                value={v.provincia_id}
                error={form.errores.provincia_id}
                onChange={(e) => cambiarProvincia(e.target.value)}
                opciones={geo.provincias.map((p) => ({ valor: p.id, etiqueta: p.nombre }))}
              >
                {v.provincia_id && !geo.provincias.some((p) => p.id === v.provincia_id) && (
                  <option value={v.provincia_id}>{v.provincia_nombre}</option>
                )}
              </Select>
              <Select
                label="Localidad"
                requerido
                disabled={!v.provincia_id || geo.cargandoLocalidades}
                placeholder={geo.cargandoLocalidades ? 'Cargando…' : 'Elegí la localidad'}
                value={v.localidad_id}
                error={form.errores.localidad_id}
                onChange={(e) => cambiarLocalidad(e.target.value)}
                opciones={geo.localidades.map((l) => ({ valor: l.id, etiqueta: l.nombre }))}
              >
                {v.localidad_id && !geo.localidades.some((l) => l.id === v.localidad_id) && (
                  <option value={v.localidad_id}>{v.localidad_nombre}</option>
                )}
              </Select>
            </>
          )}
          <Input label="Calle" {...form.campo('calle')} />
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6rem' }}>
            <Input label="Número" {...form.campo('numero')} />
            <Input label="Piso" {...form.campo('piso')} />
            <Input label="Depto" {...form.campo('dpto')} />
          </div>
          <Input label="Código postal" {...form.campo('codigo_postal')} />
        </div>
      </div>

      <div className="form-section">
        <h3 className="form-section__title">
          <HeartHandshake size={18} /> Cobertura médica
        </h3>
        {v.obras_sociales.length === 0 && (
          <p className="muted text-sm" style={{ marginBottom: '0.75rem' }}>
            Sin obra social: el paciente se registra como <strong>Particular</strong>.
          </p>
        )}
        <div className="stack-sm">
          {v.obras_sociales.map((o, i) => (
            <div key={i} className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
              <Select
                campoClassName="grow"
                label={i === 0 ? 'Obra social' : undefined}
                placeholder="Elegí una obra social"
                value={o.obra_social_id}
                onChange={(e) => setObra(i, 'obra_social_id', e.target.value)}
                opciones={(obras.data ?? []).map((x) => ({
                  valor: String(x.id),
                  etiqueta: x.nombre,
                  disabled: v.obras_sociales.some((y, j) => j !== i && y.obra_social_id === String(x.id)),
                }))}
              />
              <Input
                campoClassName="grow"
                label={i === 0 ? 'N° de afiliado' : undefined}
                value={o.numero_afiliado}
                onChange={(e) => setObra(i, 'numero_afiliado', e.target.value)}
              />
              <IconButton
                icon={Trash2}
                label="Quitar obra social"
                onClick={() => set('obras_sociales', v.obras_sociales.filter((_, j) => j !== i))}
              />
            </div>
          ))}
        </div>
        {form.errores.obras_sociales && <p className="field__error">{form.errores.obras_sociales}</p>}
        <Button
          variant="secondary"
          size="sm"
          icon={Plus}
          style={{ marginTop: '0.75rem' }}
          onClick={() => set('obras_sociales', [...v.obras_sociales, { obra_social_id: '', numero_afiliado: '' }])}
        >
          Agregar obra social
        </Button>
      </div>

      <div className="form-section">
        <Textarea label="Observaciones" rows={3} maxLength={1000} placeholder="Alergias, antecedentes, indicaciones…" {...form.campo('observaciones')} />
      </div>

      <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1.5rem' }}>
        {onCancelar && (
          <Button variant="secondary" onClick={onCancelar}>
            Cancelar
          </Button>
        )}
        <Button type="submit" icon={Save} cargando={form.enviando}>
          {editando ? 'Guardar cambios' : 'Registrar paciente'}
        </Button>
      </div>
    </form>
  );
}
