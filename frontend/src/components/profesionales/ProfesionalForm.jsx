import { useRef } from 'react';
import { Building2, Camera, HeartPulse, KeyRound, MapPin, Plus, Save, Trash2, UserRound } from 'lucide-react';
import { api } from '../../lib/api';
import { cuilValido, formatearCuil, nombreCompleto, problemaPassword, soloDigitos } from '../../lib/format';
import { useToast } from '../../context/contexts';
import { useApi } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { useGeoref } from '../../hooks/useGeoref';
import { Button, IconButton } from '../ui/Button';
import { Input, PasswordInput, Select } from '../ui/Form';
import { Alert, Avatar } from '../ui/Feedback';

const NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]{2,100}$/;
const DURACIONES = [10, 15, 20, 30, 45, 60];

/** Reduce la foto a 320px de lado y la devuelve como data URL JPEG. */
const comprimirFoto = (archivo) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 320 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('No se pudo leer la imagen'));
    img.src = URL.createObjectURL(archivo);
  });

const inicialDesde = (p) => ({
  nombre: p?.nombre ?? '',
  apellido: p?.apellido ?? '',
  cuil: p ? formatearCuil(p.cuil) : '',
  sexo: p?.sexo ?? '',
  email: p?.email ?? '',
  telefono: p?.telefono ?? '',
  calle: p?.calle ?? '',
  numero: p?.numero ?? '',
  piso: p?.piso ?? '',
  departamento: p?.departamento ?? '',
  codigo_postal: p?.codigo_postal ?? '',
  provincia_nombre: p?.provincia_nombre ?? '',
  localidad_nombre: p?.localidad_nombre ?? '',
  foto_url: p?.foto_url ?? '',
  duracion_turno: String(p?.duracion_turno ?? 15),
  especialidades: p?.especialidades?.map((e) => ({ especialidad_id: String(e.id), matricula: e.matricula, es_principal: e.es_principal })) ?? [
    { especialidad_id: '', matricula: '', es_principal: true },
  ],
  consultorio_ids: p?.consultorios?.map((c) => c.id) ?? [],
  nombre_usuario: '',
  password: '',
});

/**
 * Alta (HU1: ficha + usuario en un solo paso) y modificacion (HU3) de un
 * profesional por administracion. Con `soloContacto`, el propio profesional
 * edita solo telefono, email, domicilio y foto (HU3 criterio 5).
 */
export default function ProfesionalForm({ profesional, soloContacto = false, onGuardado, onCancelar }) {
  const toast = useToast();
  const editando = Boolean(profesional);
  const archivo = useRef(null);
  const especialidades = useApi(soloContacto ? null : '/especialidades', { activo: 'true' }, { habilitado: !soloContacto });
  const consultorios = useApi(soloContacto ? null : '/consultorios', null, { habilitado: !soloContacto });

  const form = useForm(inicialDesde(profesional), {
    validar: (v) => ({
      nombre: !soloContacto && !NOMBRE.test(v.nombre.trim()) && 'Solo letras',
      apellido: !soloContacto && !NOMBRE.test(v.apellido.trim()) && 'Solo letras',
      cuil: !soloContacto && !cuilValido(v.cuil) && 'CUIL inválido (revisá el dígito verificador)',
      email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim()) && 'Email inválido',
      telefono: !/^\d{8,15}$/.test(soloDigitos(v.telefono)) && 'Entre 8 y 15 dígitos',
      especialidades:
        !soloContacto &&
        ((v.especialidades.some((e) => !e.especialidad_id || e.matricula.trim().length < 3) &&
          'Completá especialidad y matrícula (mínimo 3 caracteres)') ||
          (v.especialidades.filter((e) => e.es_principal).length !== 1 && 'Marcá una especialidad principal')),
      consultorio_ids: !soloContacto && !v.consultorio_ids.length && 'Asigná al menos un consultorio',
      nombre_usuario: !editando && !/^[a-z0-9._-]{3,30}$/.test(v.nombre_usuario.trim().toLowerCase()) && 'De 3 a 30 caracteres: letras, números, punto o guion',
      password: !editando && problemaPassword(v.password),
    }),
  });
  const v = form.valores;
  const geo = useGeoref(null, v.provincia_nombre);

  const espIds = v.especialidades.map((e) => Number(e.especialidad_id)).filter(Boolean);
  const consultoriosCompatibles = (consultorios.data ?? []).filter((c) => c.especialidades.some((e) => espIds.includes(e.id)));

  const setEsp = (i, cambios) =>
    form.set(
      'especialidades',
      v.especialidades.map((e, j) => {
        if (cambios.es_principal) return j === i ? { ...e, ...cambios } : { ...e, es_principal: false };
        return j === i ? { ...e, ...cambios } : e;
      })
    );

  const toggleConsultorio = (id) =>
    form.set('consultorio_ids', v.consultorio_ids.includes(id) ? v.consultorio_ids.filter((x) => x !== id) : [...v.consultorio_ids, id]);

  const elegirFoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('El archivo no es una imagen');
      return;
    }
    try {
      form.set('foto_url', await comprimirFoto(file));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    const r = await form.enviar((valores) => {
      const contacto = {
        email: valores.email.trim(),
        telefono: soloDigitos(valores.telefono),
        calle: valores.calle,
        numero: valores.numero,
        piso: valores.piso,
        departamento: valores.departamento,
        codigo_postal: valores.codigo_postal,
        provincia_nombre: valores.provincia_nombre,
        localidad_nombre: valores.localidad_nombre,
        foto_url: valores.foto_url || null,
      };
      if (soloContacto) return api.put(`/profesionales/${profesional.id}`, contacto);
      const cuerpo = {
        ...contacto,
        nombre: valores.nombre.trim(),
        apellido: valores.apellido.trim(),
        cuil: soloDigitos(valores.cuil),
        sexo: valores.sexo,
        duracion_turno: Number(valores.duracion_turno),
        especialidades: valores.especialidades.map((x) => ({ ...x, especialidad_id: Number(x.especialidad_id) })),
        consultorio_ids: valores.consultorio_ids,
      };
      if (editando) return api.put(`/profesionales/${profesional.id}`, cuerpo);
      return api.post('/profesionales', { ...cuerpo, nombre_usuario: valores.nombre_usuario.trim().toLowerCase(), password: valores.password });
    });
    if (r.ok) {
      toast.success(editando ? 'Profesional actualizado' : 'Profesional registrado', editando ? undefined : 'Ya puede iniciar sesión y cargar sus horarios.');
      onGuardado?.(r.data);
    }
  };

  return (
    <form onSubmit={guardar} noValidate>
      {form.errorGeneral && (
        <Alert tipo="danger" titulo="No se pudo guardar">
          {form.errorGeneral}
        </Alert>
      )}

      <div className="form-section" style={{ marginTop: form.errorGeneral ? '1rem' : 0 }}>
        <h3 className="form-section__title">
          <UserRound size={18} /> Datos personales
        </h3>
        <div className="row" style={{ gap: '1.25rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="stack-sm" style={{ alignItems: 'center' }}>
            <Avatar nombre={nombreCompleto(v) || 'Nuevo'} foto={v.foto_url} tamano="xl" />
            <input ref={archivo} type="file" accept="image/*" hidden onChange={elegirFoto} />
            <div className="row" style={{ gap: '0.25rem' }}>
              <Button variant="secondary" size="sm" icon={Camera} onClick={() => archivo.current?.click()}>
                Foto
              </Button>
              {v.foto_url && <IconButton icon={Trash2} label="Quitar foto" onClick={() => form.set('foto_url', '')} />}
            </div>
          </div>
          <div className="form-grid grow">
            <Input label="Nombre" requerido disabled={soloContacto} {...form.campo('nombre')} />
            <Input label="Apellido" requerido disabled={soloContacto} {...form.campo('apellido')} />
            <Input label="CUIL" requerido disabled={soloContacto} placeholder="20-12345678-3" hint="11 dígitos con dígito verificador" {...form.campo('cuil')} />
            <Select
              label="Sexo"
              disabled={soloContacto}
              placeholder="Sin especificar"
              opciones={['Femenino', 'Masculino', 'X'].map((s) => ({ valor: s, etiqueta: s }))}
              {...form.campo('sexo')}
            />
          </div>
        </div>
      </div>

      <div className="form-section">
        <h3 className="form-section__title">
          <MapPin size={18} /> Contacto y domicilio
        </h3>
        <div className="form-grid form-grid--3">
          <Input label="Email" requerido type="email" hint={!editando ? 'También es el email de su usuario' : undefined} {...form.campo('email')} />
          <Input label="Teléfono" requerido inputMode="tel" {...form.campo('telefono')} />
          {geo.manual || !geo.provincias.length ? (
            <Input label="Provincia" {...form.campo('provincia_nombre')} />
          ) : (
            <Select
              label="Provincia"
              placeholder="Elegí la provincia"
              value={v.provincia_nombre}
              onChange={(e) => form.setValores((x) => ({ ...x, provincia_nombre: e.target.value, localidad_nombre: '' }))}
              opciones={geo.provincias.map((p) => ({ valor: p.nombre, etiqueta: p.nombre }))}
            />
          )}
          {geo.manual || !geo.localidades.length ? (
            <Input label="Localidad" {...form.campo('localidad_nombre')} />
          ) : (
            <Select
              label="Localidad"
              placeholder="Elegí la localidad"
              opciones={geo.localidades.map((l) => ({ valor: l.nombre, etiqueta: l.nombre }))}
              {...form.campo('localidad_nombre')}
            >
              {v.localidad_nombre && !geo.localidades.some((l) => l.nombre === v.localidad_nombre) && (
                <option value={v.localidad_nombre}>{v.localidad_nombre}</option>
              )}
            </Select>
          )}
          <Input label="Calle" {...form.campo('calle')} />
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6rem' }}>
            <Input label="Número" {...form.campo('numero')} />
            <Input label="Piso" {...form.campo('piso')} />
            <Input label="Depto" {...form.campo('departamento')} />
          </div>
          <Input label="Código postal" {...form.campo('codigo_postal')} />
        </div>
      </div>

      {!soloContacto && (
        <>
          <div className="form-section">
            <h3 className="form-section__title">
              <HeartPulse size={18} /> Especialidades y matrículas
            </h3>
            <div className="stack-sm">
              {v.especialidades.map((e, i) => (
                <div key={i} className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <Select
                    campoClassName="grow"
                    label={i === 0 ? 'Especialidad' : undefined}
                    placeholder="Elegí una especialidad"
                    value={e.especialidad_id}
                    onChange={(ev) => setEsp(i, { especialidad_id: ev.target.value })}
                    opciones={(especialidades.data ?? []).map((x) => ({
                      valor: String(x.id),
                      etiqueta: x.nombre,
                      disabled: v.especialidades.some((y, j) => j !== i && y.especialidad_id === String(x.id)),
                    }))}
                  />
                  <Input
                    campoClassName="grow"
                    label={i === 0 ? 'Matrícula' : undefined}
                    placeholder="Ej: MP 12345"
                    value={e.matricula}
                    onChange={(ev) => setEsp(i, { matricula: ev.target.value.toUpperCase() })}
                  />
                  <label className="checkbox" style={{ minHeight: 40 }}>
                    <input type="radio" name="principal" checked={e.es_principal} onChange={() => setEsp(i, { es_principal: true })} />
                    Principal
                  </label>
                  <IconButton
                    icon={Trash2}
                    label="Quitar especialidad"
                    disabled={v.especialidades.length === 1}
                    onClick={() => {
                      const resto = v.especialidades.filter((_, j) => j !== i);
                      if (!resto.some((x) => x.es_principal)) resto[0].es_principal = true;
                      form.set('especialidades', resto);
                    }}
                  />
                </div>
              ))}
            </div>
            {form.errores.especialidades && <p className="field__error" style={{ marginTop: '0.5rem' }}>{form.errores.especialidades}</p>}
            <Button
              variant="secondary"
              size="sm"
              icon={Plus}
              style={{ marginTop: '0.75rem' }}
              onClick={() => form.set('especialidades', [...v.especialidades, { especialidad_id: '', matricula: '', es_principal: false }])}
            >
              Agregar especialidad
            </Button>
          </div>

          <div className="form-section">
            <h3 className="form-section__title">
              <Building2 size={18} /> Consultorios asignados
            </h3>
            {!espIds.length ? (
              <p className="muted text-sm">Elegí al menos una especialidad para ver los consultorios que la admiten.</p>
            ) : consultoriosCompatibles.length === 0 ? (
              <Alert tipo="warning">Ningún consultorio admite estas especialidades. Configuralo en Consultorios.</Alert>
            ) : (
              <div className="choice-grid">
                {consultoriosCompatibles.map((c) => {
                  const sel = v.consultorio_ids.includes(c.id);
                  return (
                    <label key={c.id} className={`choice ${sel ? 'is-selected' : ''}`}>
                      <input type="checkbox" checked={sel} onChange={() => toggleConsultorio(c.id)} />
                      <span>
                        <span className="choice__title" style={{ display: 'block' }}>
                          Consultorio {c.numero}
                        </span>
                        <span className="choice__meta">
                          Piso {c.piso} · {c.especialidades.map((x) => x.nombre).join(', ')}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            {form.errores.consultorio_ids && <p className="field__error" style={{ marginTop: '0.5rem' }}>{form.errores.consultorio_ids}</p>}
          </div>

          <div className="form-section">
            <div className="form-grid">
              <Select
                label="Duración de cada turno"
                hint="Se puede cambiar después desde sus horarios"
                opciones={DURACIONES.map((d) => ({ valor: String(d), etiqueta: `${d} minutos` }))}
                {...form.campo('duracion_turno')}
              />
            </div>
          </div>
        </>
      )}

      {!editando && (
        <div className="form-section">
          <h3 className="form-section__title">
            <KeyRound size={18} /> Acceso al sistema
          </h3>
          <Alert tipo="info" className="" titulo="Se crea su usuario con rol Profesional">
            En el primer ingreso el sistema le pide cambiar la contraseña inicial.
          </Alert>
          <div className="form-grid" style={{ marginTop: '1rem' }}>
            <Input label="Nombre de usuario" requerido placeholder="ej: juan.perez" autoComplete="off" {...form.campo('nombre_usuario')} />
            <PasswordInput label="Contraseña inicial" requerido autoComplete="new-password" hint="Mínimo 8 caracteres, con letras y números" {...form.campo('password')} />
          </div>
        </div>
      )}

      <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1.5rem' }}>
        {onCancelar && (
          <Button variant="secondary" onClick={onCancelar}>
            Cancelar
          </Button>
        )}
        <Button type="submit" icon={Save} cargando={form.enviando}>
          {editando ? 'Guardar cambios' : 'Registrar profesional'}
        </Button>
      </div>
    </form>
  );
}
