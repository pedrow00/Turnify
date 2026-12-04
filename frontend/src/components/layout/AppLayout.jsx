import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, UserRound } from 'lucide-react';
import { useAuth } from '../../context/contexts';
import { fechaLarga, hoyIso } from '../../lib/format';
import { Avatar } from '../ui/Feedback';
import { menuPara } from './navegacion';

const capitalizar = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!abierto) return undefined;
    const cerrar = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setAbierto(false);
    };
    const escape = (e) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', cerrar);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', cerrar);
      document.removeEventListener('keydown', escape);
    };
  }, [abierto]);

  const salir = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="user-menu" ref={ref}>
      <button
        type="button"
        className="user-menu__button"
        onClick={() => setAbierto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={abierto}
      >
        <Avatar nombre={user.nombre_completo} />
        <span className="user-menu__info">
          <span className="user-menu__name">{user.nombre_completo}</span>
          <span className="user-menu__role">{user.rol_etiqueta}</span>
        </span>
        <ChevronDown size={16} className="muted" />
      </button>
      {abierto && (
        <div className="dropdown" role="menu">
          <div className="dropdown__header">
            <div className="strong">{user.nombre_completo}</div>
            <div className="muted text-xs">{user.email}</div>
          </div>
          <NavLink to="/perfil" className="dropdown__item" role="menuitem" onClick={() => setAbierto(false)}>
            <UserRound size={16} /> Mi perfil
          </NavLink>
          <button type="button" className="dropdown__item dropdown__item--danger" role="menuitem" onClick={salir}>
            <LogOut size={16} /> Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
}

export default function AppLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const [menuAbierto, setMenuAbierto] = useState(false);
  const grupos = menuPara(user);

  useEffect(() => {
    setMenuAbierto(false);
  }, [location.pathname]);

  return (
    <div className="shell">
      {menuAbierto && <div className="sidebar-backdrop" onClick={() => setMenuAbierto(false)} />}
      <aside className={`sidebar ${menuAbierto ? 'is-open' : ''}`} aria-label="Navegación principal">
        <NavLink to="/" className="sidebar__brand">
          <img src="/LogoSinLetras.png" alt="" />
          Turnify
        </NavLink>
        <nav className="sidebar__nav">
          {grupos.map((grupo) => (
            <div className="nav-group" key={grupo.titulo}>
              <div className="nav-group__title">{grupo.titulo}</div>
              {grupo.items.map((item) => {
                const Icono = item.icono;
                return (
                  <NavLink key={item.to} to={item.to} end={item.exacto} className="nav-link">
                    <Icono size={18} />
                    {item.etiqueta}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar__footer">Turnify · Gestión de turnos</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="btn btn--ghost btn--icon topbar__menu"
            onClick={() => setMenuAbierto(true)}
            aria-label="Abrir menú"
          >
            <Menu size={20} />
          </button>
          <NavLink to="/" className="topbar__brand">
            <img src="/LogoSinLetras.png" alt="" /> Turnify
          </NavLink>
          <span className="topbar__date">{capitalizar(fechaLarga(hoyIso()))}</span>
          <span className="topbar__spacer" />
          <UserMenu />
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
