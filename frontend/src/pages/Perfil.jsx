import { Building2, IdCard, KeyRound, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { fechaHora, nombreCompleto, problemaPassword } from '../lib/format';
import { useToast } from '../context/contexts';
import { useApi } from '../hooks/useApi';
import { useForm } from '../hooks/useForm';
import { Card, Details, PageHeader } from '../components/ui/Layout';
import { Button } from '../components/ui/Button';
import { PasswordInput } from '../components/ui/Form';
import { Alert, Avatar, Badge, ErrorState, Skeleton } from '../components/ui/Feedback';

/** Mi perfil (HU33) y cambio de contrasena propia (HU31). */
export default function Perfil() {
  const toast = useToast();
  const { data: u, cargando, error, recargar } = useApi('/auth/perfil');
  const form = useForm(
    { password_actual: '', password_nueva: '', password_repetir: '' },
    {
      validar: (v) => ({
        password_actual: !v.password_actual && 'Ingresá tu contraseña actual',
        password_nueva: problemaPassword(v.password_nueva),
        password_repetir: v.password_nueva !== v.password_repetir && 'Las contraseñas no coinciden',
      }),
    }
  );

  const cambiar = async (e) => {
    e.preventDefault();
    const r = await form.enviar((v) => api.put('/auth/password', v));
    if (r.ok) {
      toast.success('Contraseña actualizada', 'Se cerraron tus otras sesiones abiertas.');
      form.setValores({ password_actual: '', password_nueva: '', password_repetir: '' });
    }
  };

  if (error) return <ErrorState error={error} onRetry={recargar} />;
  if (cargando && !u) return <Skeleton alto={320} />;
  const ficha = u.ficha_profesional;

  return (
    <>
      <PageHeader titulo="Mi perfil" subtitulo="Tus datos de cuenta. Para cambiarlos, consultá con el administrador." />
      <div className="grid grid--2" style={{ alignItems: 'start' }}>
        <div className="stack" style={{ gap: '1.25rem' }}>
          <div className="card">
            <div className="profile-hero">
              <Avatar nombre={nombreCompleto(u)} tamano="xl" />
              <div>
                <h2 style={{ fontSize: 'var(--fs-xl)' }}>{nombreCompleto(u)}</h2>
                <div className="row" style={{ marginTop: '0.35rem' }}>
                  <Badge tono="brand">{u.rol_etiqueta}</Badge>
                  <span className="muted text-sm">@{u.nombre_usuario}</span>
                </div>
              </div>
            </div>
            <div className="card__body">
              <Details
                items={[
                  { etiqueta: 'Nombre', valor: u.nombre },
                  { etiqueta: 'Apellido', valor: u.apellido },
                  { etiqueta: 'Usuario', valor: u.nombre_usuario },
                  { etiqueta: 'CUIL', valor: u.cuil_formateado },
                  { etiqueta: 'Email', valor: u.email, ancho: true },
                  { etiqueta: 'Rol', valor: u.rol_etiqueta },
                  { etiqueta: 'Cuenta creada', valor: fechaHora(u.fecha_creacion) },
                ]}
              />
            </div>
          </div>

          {ficha && (
            <Card titulo="Mi actividad profesional">
              <div className="stack-sm">
                {ficha.especialidades.map((e) => (
                  <div key={e.id} className="info-row">
                    <IdCard size={18} />
                    <span className="grow">
                      <strong>{e.nombre}</strong> · Matrícula {e.matricula}
                    </span>
                    {e.es_principal && <span className="tag tag--principal">Principal</span>}
                  </div>
                ))}
                {ficha.consultorios.map((c) => (
                  <div key={c.id} className="info-row">
                    <Building2 size={18} />
                    <span>
                      Consultorio {c.numero} · Piso {c.piso} · {c.ubicacion}
                    </span>
                  </div>
                ))}
                <p className="muted text-sm">Turnos de {ficha.duracion_turno} minutos.</p>
              </div>
            </Card>
          )}
        </div>

        <Card titulo="Cambiar contraseña" subtitulo="Al cambiarla se cierran tus otras sesiones abiertas.">
          <form className="stack" onSubmit={cambiar} noValidate>
            {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
            <PasswordInput label="Contraseña actual" autoComplete="current-password" {...form.campo('password_actual')} />
            <PasswordInput
              label="Nueva contraseña"
              autoComplete="new-password"
              hint="Mínimo 8 caracteres, con al menos una letra y un número"
              {...form.campo('password_nueva')}
            />
            <PasswordInput label="Repetir nueva contraseña" autoComplete="new-password" {...form.campo('password_repetir')} />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="submit" icon={KeyRound} cargando={form.enviando}>
                Actualizar contraseña
              </Button>
            </div>
            <div className="row muted text-xs">
              <ShieldCheck size={14} /> Tu contraseña se guarda cifrada y nunca se muestra.
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
