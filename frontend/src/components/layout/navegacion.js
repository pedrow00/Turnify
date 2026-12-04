import {
  BarChart3,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  ClipboardList,
  HeartPulse,
  LayoutDashboard,
  ShieldCheck,
  Stethoscope,
  UserCog,
  Users,
} from 'lucide-react';
import { ROLES } from '../../lib/permisos';

const { ADMIN, SECRETARIA, PROFESIONAL } = ROLES;

/**
 * Menu lateral por rol (HU32 criterio 1): cada usuario ve solo las secciones
 * que la matriz de permisos le habilita.
 */
export const menuPara = (user) => {
  const rol = user?.rol;
  const esProf = rol === PROFESIONAL;

  const grupos = [
    {
      titulo: 'Atención',
      items: [
        { to: '/', etiqueta: 'Inicio', icono: LayoutDashboard, exacto: true },
        { to: '/agenda', etiqueta: esProf ? 'Mi agenda' : 'Agenda', icono: CalendarDays },
        { to: '/turnos', etiqueta: esProf ? 'Mis turnos' : 'Turnos', icono: ClipboardList },
        { to: '/pacientes', etiqueta: 'Pacientes', icono: Users },
      ],
    },
    {
      titulo: esProf ? 'Mi trabajo' : 'Profesionales',
      items: esProf
        ? [
            { to: `/profesionales/${user.profesional_id}`, etiqueta: 'Mi ficha', icono: Stethoscope },
            { to: '/horarios', etiqueta: 'Mis horarios', icono: CalendarClock },
            { to: '/consultorios', etiqueta: 'Mis consultorios', icono: Building2 },
          ]
        : [
            { to: '/profesionales', etiqueta: 'Profesionales', icono: Stethoscope },
            { to: '/horarios', etiqueta: 'Horarios y ausencias', icono: CalendarClock },
          ],
    },
  ];

  if (rol === ADMIN || rol === SECRETARIA) {
    const items = [
      { to: '/especialidades', etiqueta: 'Especialidades', icono: HeartPulse },
      { to: '/consultorios', etiqueta: 'Consultorios', icono: Building2 },
    ];
    if (rol === ADMIN) {
      items.push(
        { to: '/obras-sociales', etiqueta: 'Obras sociales', icono: ShieldCheck },
        { to: '/feriados', etiqueta: 'Feriados', icono: CalendarOff },
        { to: '/usuarios', etiqueta: 'Usuarios', icono: UserCog },
        { to: '/reportes', etiqueta: 'Reportes', icono: BarChart3 }
      );
    }
    grupos.push({ titulo: rol === ADMIN ? 'Administración' : 'Clínica', items });
  }

  return grupos;
};
