import { CalendarCheck2, ShieldCheck, Stethoscope, Users } from 'lucide-react';

const FEATURES = [
  { icono: CalendarCheck2, texto: 'Agenda en tiempo real con horarios libres al instante' },
  { icono: Users, texto: 'Pacientes, obras sociales e historial de turnos' },
  { icono: Stethoscope, texto: 'Cada profesional gestiona sus horarios y ausencias' },
  { icono: ShieldCheck, texto: 'Permisos por rol y registro de cada cambio' },
];

export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <aside className="auth__aside">
        <div className="auth__brand">
          <img src="/LogoSinLetras.png" alt="" />
          Turnify
        </div>
        <div className="auth__pitch">
          <h2>La agenda de tu clínica, ordenada y sin superposiciones.</h2>
          <p>Turnos, pacientes y profesionales en un solo lugar, con la disponibilidad calculada al instante.</p>
          <div className="auth__features">
            {FEATURES.map(({ icono: Icono, texto }) => (
              <div className="auth__feature" key={texto}>
                <span>
                  <Icono size={18} />
                </span>
                {texto}
              </div>
            ))}
          </div>
        </div>
        <div className="auth__foot">© {new Date().getFullYear()} Turnify · Sistema de gestión de turnos</div>
      </aside>
      <main className="auth__main">
        <div className="auth__card">
          <div className="auth__mobile-brand">
            <img src="/LogoSinLetras.png" alt="" />
            Turnify
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
