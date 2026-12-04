import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider';
import { ToastProvider } from './context/ToastProvider';
import AppLayout from './components/layout/AppLayout';
import { NoEncontrado, RequireAuth, RequirePermiso } from './components/layout/Guards';
import { Skeleton } from './components/ui/Feedback';
import Login from './pages/auth/Login';
import { CambiarPasswordObligatorio, RecuperarPassword, RestablecerPassword } from './pages/auth/Recuperacion';

// Cada pantalla se descarga recien cuando se visita (code splitting).
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Perfil = lazy(() => import('./pages/Perfil'));
const Agenda = lazy(() => import('./pages/turnos/Agenda'));
const ListadoTurnos = lazy(() => import('./pages/turnos/ListadoTurnos'));
const NuevoTurno = lazy(() => import('./pages/turnos/NuevoTurno'));
const Pacientes = lazy(() => import('./pages/pacientes/Pacientes'));
const PacienteDetalle = lazy(() => import('./pages/pacientes/PacienteDetalle'));
const NuevoPaciente = lazy(() => import('./pages/pacientes/NuevoPaciente'));
const Profesionales = lazy(() => import('./pages/profesionales/Profesionales'));
const ProfesionalDetalle = lazy(() => import('./pages/profesionales/ProfesionalDetalle'));
const NuevoProfesional = lazy(() => import('./pages/profesionales/NuevoProfesional'));
const Horarios = lazy(() => import('./pages/profesionales/Horarios'));
const Especialidades = lazy(() => import('./pages/admin/Especialidades'));
const Consultorios = lazy(() => import('./pages/admin/Consultorios'));
const ObrasSociales = lazy(() => import('./pages/admin/ObrasSociales'));
const Feriados = lazy(() => import('./pages/admin/Feriados'));
const Usuarios = lazy(() => import('./pages/admin/Usuarios'));
const Reportes = lazy(() => import('./pages/admin/Reportes'));

/** Envuelve una pantalla con el permiso que exige la matriz (HU32). */
const conPermiso = (permiso, elemento) => (
  <RequirePermiso permiso={permiso}>
    <Suspense fallback={<Skeleton alto={360} style={{ borderRadius: 14 }} />}>{elemento}</Suspense>
  </RequirePermiso>
);

const cargar = (elemento) => <Suspense fallback={<Skeleton alto={360} style={{ borderRadius: 14 }} />}>{elemento}</Suspense>;

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/recuperar-password" element={<RecuperarPassword />} />
            <Route path="/restablecer-password" element={<RestablecerPassword />} />
            <Route
              path="/cambiar-password"
              element={
                <RequireAuth>
                  <CambiarPasswordObligatorio />
                </RequireAuth>
              }
            />

            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={cargar(<Dashboard />)} />
              <Route path="perfil" element={cargar(<Perfil />)} />

              <Route path="agenda" element={conPermiso('turnos.ver', <Agenda />)} />
              <Route path="turnos" element={conPermiso('turnos.ver', <ListadoTurnos />)} />
              <Route path="turnos/nuevo" element={conPermiso('turnos.crear', <NuevoTurno />)} />

              <Route path="pacientes" element={conPermiso('pacientes.ver', <Pacientes />)} />
              <Route path="pacientes/nuevo" element={conPermiso('pacientes.crear', <NuevoPaciente />)} />
              <Route path="pacientes/:id" element={conPermiso('pacientes.ver', <PacienteDetalle />)} />

              <Route path="profesionales" element={conPermiso('profesionales.listar', <Profesionales />)} />
              <Route path="profesionales/nuevo" element={conPermiso('profesionales.crear', <NuevoProfesional />)} />
              <Route path="profesionales/:id" element={conPermiso('profesionales.ver', <ProfesionalDetalle />)} />
              <Route path="horarios" element={conPermiso('horarios.gestionar', <Horarios />)} />

              <Route path="especialidades" element={conPermiso('especialidades.ver', <Especialidades />)} />
              <Route path="consultorios" element={conPermiso('consultorios.ver', <Consultorios />)} />
              <Route path="obras-sociales" element={conPermiso('obras.gestionar', <ObrasSociales />)} />
              <Route path="feriados" element={conPermiso('feriados.gestionar', <Feriados />)} />
              <Route path="usuarios" element={conPermiso('usuarios.gestionar', <Usuarios />)} />
              <Route path="reportes" element={conPermiso('reportes.ver', <Reportes />)} />

              <Route path="*" element={<NoEncontrado />} />
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
