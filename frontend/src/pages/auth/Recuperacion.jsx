import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, MailCheck, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { problemaPassword } from '../../lib/format';
import { useForm } from '../../hooks/useForm';
import { useAuth, useToast } from '../../context/contexts';
import { Button } from '../../components/ui/Button';
import { Input, PasswordInput } from '../../components/ui/Form';
import { Alert, Skeleton } from '../../components/ui/Feedback';
import AuthLayout from './AuthLayout';

/** Pedido del enlace (HU49 criterios 1 a 3). */
export function RecuperarPassword() {
  const [enviado, setEnviado] = useState('');
  const form = useForm(
    { email: '' },
    { validar: (v) => ({ email: !/^\S+@\S+\.\S+$/.test(v.email.trim()) && 'Ingresá un email válido' }) }
  );

  const enviar = async (e) => {
    e.preventDefault();
    const r = await form.enviar((v) => api.post('/auth/recuperar', { email: v.email.trim() }));
    if (r.ok) setEnviado(r.data.mensaje);
  };

  return (
    <AuthLayout>
      <Link to="/login" className="row text-sm" style={{ marginBottom: '1.25rem' }}>
        <ArrowLeft size={16} /> Volver al inicio de sesión
      </Link>
      <h1>Recuperar contraseña</h1>
      <p className="lead">Te enviamos un enlace a tu email para crear una contraseña nueva.</p>
      {enviado ? (
        <div className="stack">
          <Alert tipo="success" titulo="Revisá tu correo">
            {enviado}. El enlace vence en 30 minutos.
          </Alert>
          <Button to="/login" variant="secondary" block>
            Volver al inicio de sesión
          </Button>
        </div>
      ) : (
        <form className="stack" onSubmit={enviar} noValidate>
          {form.errorGeneral && (
            <Alert tipo="danger">{form.errorGeneral}</Alert>
          )}
          <Input label="Email" type="email" autoComplete="email" autoFocus {...form.campo('email')} />
          <Button type="submit" size="lg" block icon={Send} cargando={form.enviando}>
            Enviar enlace
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

const validarNueva = (v) => ({
  password_nueva: problemaPassword(v.password_nueva),
  password_repetir: v.password_nueva !== v.password_repetir && 'Las contraseñas no coinciden',
});

/** Nueva contrasena desde el enlace (HU49 criterios 4 a 6). */
export function RestablecerPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const toast = useToast();
  const [valido, setValido] = useState(null);
  const form = useForm({ password_nueva: '', password_repetir: '' }, { validar: validarNueva });

  useEffect(() => {
    let activo = true;
    api
      .get(`/auth/recuperar/${encodeURIComponent(token || 'x')}`)
      .then((r) => activo && setValido(r.valido))
      .catch(() => activo && setValido(false));
    return () => {
      activo = false;
    };
  }, [token]);

  const enviar = async (e) => {
    e.preventDefault();
    const r = await form.enviar((v) => api.post('/auth/restablecer', { token, ...v }));
    if (r.ok) {
      toast.success('Contraseña actualizada', 'Ya podés iniciar sesión');
      navigate('/login', { replace: true });
    } else if (r.error?.code === 'TOKEN_INVALIDO') {
      setValido(false);
    }
  };

  return (
    <AuthLayout>
      <h1>Nueva contraseña</h1>
      <p className="lead">Elegí una contraseña de al menos 8 caracteres, con letras y números.</p>
      {valido === null && <Skeleton alto={120} />}
      {valido === false && (
        <div className="stack">
          <Alert tipo="danger" titulo="El enlace no es válido o venció">
            Pedí uno nuevo para restablecer tu contraseña.
          </Alert>
          <Button to="/recuperar-password" icon={MailCheck} block>
            Pedir un enlace nuevo
          </Button>
        </div>
      )}
      {valido && (
        <form className="stack" onSubmit={enviar} noValidate>
          {form.errorGeneral && (
            <Alert tipo="danger">{form.errorGeneral}</Alert>
          )}
          <PasswordInput label="Nueva contraseña" autoComplete="new-password" autoFocus {...form.campo('password_nueva')} />
          <PasswordInput label="Repetir contraseña" autoComplete="new-password" {...form.campo('password_repetir')} />
          <Button type="submit" size="lg" block icon={KeyRound} cargando={form.enviando}>
            Guardar contraseña
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

/** Cambio obligatorio de la contrasena temporal (HU35 criterio 2). */
export function CambiarPasswordObligatorio() {
  const { user, refrescar, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const form = useForm({ password_actual: '', password_nueva: '', password_repetir: '' }, { validar: validarNueva });

  const enviar = async (e) => {
    e.preventDefault();
    const r = await form.enviar((v) => api.put('/auth/password', v));
    if (r.ok) {
      await refrescar();
      toast.success('Contraseña actualizada', 'Bienvenido/a a Turnify');
      navigate('/', { replace: true });
    }
  };

  return (
    <AuthLayout>
      <h1>Creá tu contraseña</h1>
      <p className="lead">
        Hola {user?.nombre}. Tu contraseña es temporal: elegí una nueva para empezar a usar el sistema.
      </p>
      <form className="stack" onSubmit={enviar} noValidate>
        {form.errorGeneral && (
          <Alert tipo="danger">{form.errorGeneral}</Alert>
        )}
        <PasswordInput label="Contraseña temporal" autoComplete="current-password" autoFocus {...form.campo('password_actual')} />
        <PasswordInput label="Nueva contraseña" autoComplete="new-password" hint="Mínimo 8 caracteres, con letras y números" {...form.campo('password_nueva')} />
        <PasswordInput label="Repetir nueva contraseña" autoComplete="new-password" {...form.campo('password_repetir')} />
        <Button type="submit" size="lg" block icon={KeyRound} cargando={form.enviando}>
          Guardar y continuar
        </Button>
        <Button variant="ghost" block onClick={() => logout().then(() => navigate('/login'))}>
          Cerrar sesión
        </Button>
      </form>
    </AuthLayout>
  );
}
