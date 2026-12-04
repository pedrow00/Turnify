import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, UserRound } from 'lucide-react';
import { useAuth } from '../../context/contexts';
import { useForm } from '../../hooks/useForm';
import { Button } from '../../components/ui/Button';
import { Input, PasswordInput } from '../../components/ui/Form';
import { Alert } from '../../components/ui/Feedback';
import AuthLayout from './AuthLayout';

// Usuarios del seed demo, para la presentacion. Se ocultan en produccion.
const DEMO = import.meta.env.DEV
  ? [
      { usuario: 'ana.gomez', rol: 'Administrador' },
      { usuario: 'carla.lopez', rol: 'Secretaria' },
      { usuario: 'juan.puguita', rol: 'Profesional' },
    ]
  : [];

export default function Login() {
  const { user, login, avisoSesion, limpiarAviso } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const form = useForm(
    { identificador: '', password: '' },
    {
      validar: (v) => ({
        identificador: !v.identificador.trim() && 'Campo obligatorio',
        password: !v.password && 'Campo obligatorio',
      }),
    }
  );

  if (user) return <Navigate to={user.debe_cambiar_password ? '/cambiar-password' : '/'} replace />;

  const enviar = async (e) => {
    e.preventDefault();
    limpiarAviso();
    const r = await form.enviar((v) => login(v.identificador.trim(), v.password));
    if (r.ok) {
      const destino = r.data.debe_cambiar_password ? '/cambiar-password' : location.state?.desde || '/';
      navigate(destino, { replace: true });
    }
  };

  return (
    <AuthLayout>
      <h1>Iniciar sesión</h1>
      <p className="lead">Ingresá con tu email, nombre de usuario o CUIL.</p>

      <form className="stack" onSubmit={enviar} noValidate>
        {avisoSesion && <Alert tipo="warning">{avisoSesion}</Alert>}
        {form.errorGeneral && (
          <Alert tipo="danger">{form.errorGeneral}</Alert>
        )}
        <Input
          label="Usuario, email o CUIL"
          autoComplete="username"
          autoFocus
          placeholder="ej: carla.lopez"
          {...form.campo('identificador')}
        />
        <PasswordInput label="Contraseña" autoComplete="current-password" {...form.campo('password')} />
        <div className="row-between">
          <span />
          <Link to="/recuperar-password" className="text-sm">
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <Button type="submit" size="lg" block icon={LogIn} cargando={form.enviando}>
          Ingresar
        </Button>
      </form>

      {DEMO.length > 0 && (
        <div className="demo-users">
          <div className="strong text-sm">Usuarios de demostración</div>
          <div className="muted text-xs">Contraseña: Turnify2026!</div>
          <div className="demo-users__list">
            {DEMO.map((d) => (
              <button
                key={d.usuario}
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => form.setValores({ identificador: d.usuario, password: 'Turnify2026!' })}
              >
                <UserRound size={14} /> {d.rol}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
