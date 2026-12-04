import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export function PageHeader({ titulo, subtitulo, acciones, migas }) {
  return (
    <header className="page-header">
      <div className="grow">
        {migas && (
          <nav className="breadcrumb" aria-label="Ruta">
            {migas.map((m, i) => (
              <span key={m.etiqueta} className="row" style={{ gap: '0.35rem' }}>
                {i > 0 && <ChevronRight size={14} />}
                {m.to ? <Link to={m.to}>{m.etiqueta}</Link> : <span>{m.etiqueta}</span>}
              </span>
            ))}
          </nav>
        )}
        <h1 className="page-header__title">{titulo}</h1>
        {subtitulo && <p className="page-header__subtitle">{subtitulo}</p>}
      </div>
      {acciones && <div className="page-header__actions">{acciones}</div>}
    </header>
  );
}

export function Card({ titulo, subtitulo, acciones, children, footer, flush = false, className = '', style }) {
  return (
    <section className={`card ${flush ? 'card--flush' : ''} ${className}`} style={style}>
      {(titulo || acciones) && (
        <div className="card__header">
          <div>
            {titulo && <h2 className="card__title">{titulo}</h2>}
            {subtitulo && <p className="card__subtitle">{subtitulo}</p>}
          </div>
          {acciones && <div className="row">{acciones}</div>}
        </div>
      )}
      {flush ? children : <div className="card__body">{children}</div>}
      {footer && <div className="card__footer">{footer}</div>}
    </section>
  );
}

export function Stat({ icono: Icono, tono = 'brand', etiqueta, valor, ayuda }) {
  return (
    <div className="card stat">
      <div className={`stat__icon tone-${tono}`}>
        <Icono size={22} />
      </div>
      <div className="grow">
        <div className="stat__label">{etiqueta}</div>
        <div className="stat__value">{valor}</div>
        {ayuda && <div className="stat__hint">{ayuda}</div>}
      </div>
    </div>
  );
}

export function Tabs({ tabs, activa, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => {
        const Icono = t.icono;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activa === t.id}
            className={`tab ${activa === t.id ? 'is-active' : ''}`}
            onClick={() => onChange(t.id)}
          >
            {Icono && <Icono size={16} />}
            {t.etiqueta}
            {t.contador !== undefined && <span className="tab__count">{t.contador}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Pagination({ pagina, total, porPagina, onChange }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (total <= porPagina) return null;
  const desde = (pagina - 1) * porPagina + 1;
  const hasta = Math.min(total, pagina * porPagina);
  return (
    <div className="pagination">
      <span>
        Mostrando <strong>{desde}</strong>–<strong>{hasta}</strong> de <strong>{total}</strong>
      </span>
      <div className="row">
        <button type="button" className="btn btn--secondary btn--sm" disabled={pagina <= 1} onClick={() => onChange(pagina - 1)}>
          <ChevronLeft size={16} /> Anterior
        </button>
        <span className="text-sm">
          Página {pagina} de {paginas}
        </span>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          disabled={pagina >= paginas}
          onClick={() => onChange(pagina + 1)}
        >
          Siguiente <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export function Details({ items, columnas }) {
  return (
    <dl className={`details ${columnas ? `details--${columnas}` : ''}`}>
      {items
        .filter((i) => !i.oculto)
        .map((i) => (
          <div key={i.etiqueta} style={i.ancho ? { gridColumn: '1 / -1' } : undefined}>
            <dt>{i.etiqueta}</dt>
            <dd>{i.valor || i.valor === 0 ? i.valor : <span className="muted">—</span>}</dd>
          </div>
        ))}
    </dl>
  );
}
