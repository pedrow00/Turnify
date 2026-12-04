import { useState } from 'react';
import { KeyRound, Pencil, Power, RotateCcw, ShieldCheck, UserCog, UserPlus } from 'lucide-react';
import { api } from '../../lib/api';
import { cuilValido, fechaHora, formatearCuil, nombreCompleto, problemaPassword, soloDigitos } from '../../lib/format';
import { useAuth, useToast } from '../../context/contexts';
import { useApi, useDebounce } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { Card, PageHeader } from '../../components/ui/Layout';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, PasswordInput, SearchInput, Select } from '../../components/ui/Form';
import { ActivoBadge, Alert, Avatar, Badge, Empty, ErrorState, SkeletonRows } from '../../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../../components/ui/Overlay';

const TONO_ROL = { admin: 'violet', secretaria: 'brand', profesional: 'success' };
const NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]{2,100}$/;

const validarIdentidad = (v) => ({
  nombre: !NOMBRE.test(v.nombre.trim()) && 'Solo letras',
  apellido: !NOMBRE.test(v.apellido.trim()) && 'Solo letras',
  email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim()) && 'Email inválido',
  nombre_usuario: !/^[a-z0-9._-]{3,30}$/.test(v.nombre_usuario.trim().toLowerCase()) && 'De 3 a 30 caracteres',
  cuil: !cuilValido(v.cuil) && 'CUIL inválido',
});

/** Alta (HU26) y modificacion de datos (HU28). */
function UsuarioModal({ usuario, onClose, onListo }) {
  const toast = useToast();
  const form = useForm(
    {
      nombre: usuario?.nombre ?? '',
      apellido: usuario?.apellido ?? '',
      email: usuario?.email ?? '',
      nombre_usuario: usuario?.nombre_usuario ?? '',
      cuil: usuario ? formatearCuil(usuario.cuil) : '',
      rol: 'secretaria',
      password: '',
    },
    { validar: (v) => ({ ...validarIdentidad(v), password: !usuario && problemaPassword(v.password) }) }
  );

  const guardar = async () => {
    const r = await form.enviar((v) => {
      const cuerpo = { ...v, cuil: soloDigitos(v.cuil), nombre_usuario: v.nombre_usuario.trim().toLowerCase() };
      return usuario ? api.put(`/usuarios/${usuario.id}`, cuerpo) : api.post('/usuarios', cuerpo);
    });
    if (r.ok) {
      toast.success(usuario ? 'Usuario actualizado' : 'Usuario creado', usuario ? undefined : 'Deberá cambiar la contraseña al ingresar.');
      onListo();
    }
  };

  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={usuario ? `Editar datos de ${nombreCompleto(usuario)}` : 'Nuevo usuario'}
      subtitulo={usuario ? undefined : 'Para administradores y secretarias. Los profesionales se registran desde Profesionales.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar} cargando={form.enviando}>
            {usuario ? 'Guardar cambios' : 'Crear usuario'}
          </Button>
        </>
      }
    >
      <div className="stack">
        {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
        <div className="form-grid">
          <Input label="Nombre" requerido autoFocus {...form.campo('nombre')} />
          <Input label="Apellido" requerido {...form.campo('apellido')} />
          <Input label="Email" requerido type="email" {...form.campo('email')} />
          <Input label="CUIL" requerido placeholder="27-12345678-9" {...form.campo('cuil')} />
          <Input label="Nombre de usuario" requerido autoComplete="off" {...form.campo('nombre_usuario')} />
          {!usuario && (
            <Select
              label="Rol"
              requerido
              opciones={[
                { valor: 'secretaria', etiqueta: 'Secretaria' },
                { valor: 'admin', etiqueta: 'Administrador' },
              ]}
              {...form.campo('rol')}
            />
          )}
          {!usuario && (
            <PasswordInput
              label="Contraseña inicial"
              requerido
              autoComplete="new-password"
              hint="Se le pedirá cambiarla al ingresar"
              campoClassName="span-all"
              {...form.campo('password')}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Cambio de rol (HU28 criterios 2 a 4). */
function RolModal({ usuario, onClose, onListo }) {
  const toast = useToast();
  const fichas = useApi('/usuarios/fichas-disponibles');
  const form = useForm({ rol: usuario.rol, profesional_id: usuario.profesional_id ? String(usuario.profesional_id) : '' });
  const guardar = async () => {
    const r = await form.enviar((v) => api.put(`/usuarios/${usuario.id}/rol`, { rol: v.rol, profesional_id: Number(v.profesional_id) || null }));
    if (r.ok) {
      toast.success('Rol actualizado', 'Los permisos nuevos se aplican en su próxima acción.');
      onListo();
    }
  };
  const opcionesFichas = (fichas.data ?? []).map((f) => ({ valor: String(f.id), etiqueta: `${f.apellido}, ${f.nombre}` }));
  if (usuario.profesional) {
    opcionesFichas.unshift({ valor: String(usuario.profesional.id), etiqueta: `${usuario.profesional.apellido}, ${usuario.profesional.nombre} (actual)` });
  }
  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={`Cambiar rol de ${nombreCompleto(usuario)}`}
      tamano="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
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
        <Select
          label="Rol"
          opciones={[
            { valor: 'admin', etiqueta: 'Administrador' },
            { valor: 'secretaria', etiqueta: 'Secretaria' },
            { valor: 'profesional', etiqueta: 'Profesional' },
          ]}
          {...form.campo('rol')}
        />
        {form.valores.rol === 'profesional' && (
          <Select
            label="Ficha de profesional vinculada"
            requerido
            placeholder={opcionesFichas.length ? 'Elegí la ficha' : 'No hay fichas sin usuario'}
            hint="Un usuario profesional necesita una ficha sin usuario vinculado"
            opciones={opcionesFichas}
            {...form.campo('profesional_id')}
          />
        )}
      </div>
    </Modal>
  );
}

/** Contrasena temporal (HU35). */
function PasswordModal({ usuario, onClose, onListo }) {
  const toast = useToast();
  const form = useForm({ password: '' }, { validar: (v) => ({ password: problemaPassword(v.password) }) });
  const guardar = async () => {
    const r = await form.enviar((v) => api.put(`/usuarios/${usuario.id}/password`, v));
    if (r.ok) {
      toast.success('Contraseña temporal asignada', 'Se cerraron sus sesiones abiertas.');
      onListo();
    }
  };
  return (
    <Modal
      abierto
      onClose={onClose}
      titulo="Asignar contraseña temporal"
      subtitulo={`${nombreCompleto(usuario)} deberá cambiarla al iniciar sesión.`}
      tamano="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button icon={KeyRound} onClick={guardar} cargando={form.enviando}>
            Asignar
          </Button>
        </>
      }
    >
      {form.errorGeneral && <Alert tipo="danger">{form.errorGeneral}</Alert>}
      <PasswordInput label="Contraseña temporal" requerido autoFocus autoComplete="new-password" {...form.campo('password')} />
    </Modal>
  );
}

function AccionesUsuario({ usuario, esYo, onAccion }) {
  return (
    <>
      <IconButton icon={Pencil} label="Editar datos" onClick={() => onAccion('datos')} />
      {!esYo && <IconButton icon={ShieldCheck} label="Cambiar rol" onClick={() => onAccion('rol')} />}
      <IconButton icon={KeyRound} label="Asignar contraseña temporal" onClick={() => onAccion('password')} />
      {!esYo && (
        <IconButton
          icon={usuario.activo ? Power : RotateCcw}
          label={usuario.activo ? 'Desactivar' : 'Reactivar'}
          onClick={() => onAccion('estado')}
        />
      )}
    </>
  );
}

/** Gestion de usuarios: solo administrador (HU26, HU27, HU28, HU34, HU35). */
export default function Usuarios() {
  const { user } = useAuth();
  const toast = useToast();
  const [busqueda, setBusqueda] = useState('');
  const [rol, setRol] = useState('');
  const [activo, setActivo] = useState('');
  const q = useDebounce(busqueda.trim(), 300);
  const { data, cargando, error, recargar } = useApi('/usuarios', { q, rol, activo });
  const [modal, setModal] = useState(null);
  const [procesando, setProcesando] = useState(false);

  const listo = () => {
    setModal(null);
    recargar();
  };

  const cambiarEstado = async () => {
    const u = modal.usuario;
    setProcesando(true);
    try {
      await api.put(`/usuarios/${u.id}/estado`, { activo: !u.activo });
      toast.success(u.activo ? 'Usuario desactivado' : 'Usuario reactivado');
      listo();
    } catch (e) {
      toast.error('No se pudo cambiar el estado', e.message);
      setModal(null);
    } finally {
      setProcesando(false);
    }
  };

  return (
    <>
      <PageHeader
        titulo="Usuarios"
        subtitulo="Quién tiene acceso al sistema y con qué rol."
        acciones={
          <Button icon={UserPlus} onClick={() => setModal({ tipo: 'nuevo' })}>
            Nuevo usuario
          </Button>
        }
      />
      <Card flush>
        <div className="toolbar">
          <SearchInput label="Buscar" value={busqueda} onChange={setBusqueda} placeholder="Nombre, usuario, email o CUIL" />
          <Select
            label="Rol"
            placeholder="Todos"
            value={rol}
            onChange={(e) => setRol(e.target.value)}
            opciones={[
              { valor: 'admin', etiqueta: 'Administrador' },
              { valor: 'secretaria', etiqueta: 'Secretaria' },
              { valor: 'profesional', etiqueta: 'Profesional' },
            ]}
          />
          <Select
            label="Estado"
            placeholder="Todos"
            value={activo}
            onChange={(e) => setActivo(e.target.value)}
            opciones={[
              { valor: 'true', etiqueta: 'Activos' },
              { valor: 'false', etiqueta: 'Inactivos' },
            ]}
          />
        </div>
        {cargando && !data ? (
          <SkeletonRows filas={6} columnas={5} />
        ) : error ? (
          <ErrorState error={error} onRetry={recargar} />
        ) : !data.length ? (
          <Empty icono={UserCog} titulo="No se encontraron usuarios" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Email</th>
                  <th>CUIL</th>
                  <th>Rol</th>
                  <th>Último acceso</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((u) => (
                  <tr key={u.id} className={u.activo ? '' : 'is-muted'}>
                    <td>
                      <div className="person">
                        <Avatar nombre={nombreCompleto(u)} />
                        <div>
                          <div className="cell-main">
                            {u.apellido}, {u.nombre} {u.id === user.id && <Badge tono="gray">Vos</Badge>}
                          </div>
                          <div className="cell-sub">@{u.nombre_usuario}</div>
                        </div>
                      </div>
                    </td>
                    <td>{u.email}</td>
                    <td className="mono nowrap">{u.cuil_formateado}</td>
                    <td>
                      <Badge tono={TONO_ROL[u.rol]}>{u.rol_etiqueta}</Badge>
                      {u.profesional && <div className="cell-sub">Ficha: {nombreCompleto(u.profesional)}</div>}
                      {u.debe_cambiar_password && <div className="cell-sub">Contraseña temporal</div>}
                    </td>
                    <td className="text-sm nowrap">{u.ultimo_acceso ? fechaHora(u.ultimo_acceso) : <span className="muted">Nunca</span>}</td>
                    <td>
                      <ActivoBadge activo={u.activo} />
                    </td>
                    <td className="cell-actions">
                      <AccionesUsuario usuario={u} esYo={u.id === user.id} onAccion={(tipo) => setModal({ tipo, usuario: u })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modal?.tipo === 'nuevo' && <UsuarioModal onClose={() => setModal(null)} onListo={listo} />}
      {modal?.tipo === 'datos' && <UsuarioModal usuario={modal.usuario} onClose={() => setModal(null)} onListo={listo} />}
      {modal?.tipo === 'rol' && <RolModal usuario={modal.usuario} onClose={() => setModal(null)} onListo={listo} />}
      {modal?.tipo === 'password' && <PasswordModal usuario={modal.usuario} onClose={() => setModal(null)} onListo={listo} />}
      <ConfirmDialog
        abierto={modal?.tipo === 'estado'}
        onClose={() => setModal(null)}
        onConfirm={cambiarEstado}
        cargando={procesando}
        variante={modal?.usuario?.activo ? 'danger' : 'primary'}
        titulo={modal?.usuario?.activo ? `¿Desactivar a ${nombreCompleto(modal?.usuario)}?` : `¿Reactivar a ${nombreCompleto(modal?.usuario)}?`}
        textoConfirmar={modal?.usuario?.activo ? 'Desactivar' : 'Reactivar'}
      >
        {modal?.usuario?.activo
          ? 'Pierde el acceso al sistema y se cierra su sesión. Su historial se conserva.'
          : 'Podrá volver a iniciar sesión con su contraseña anterior.'}
      </ConfirmDialog>
    </>
  );
}
