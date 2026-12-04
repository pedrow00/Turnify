import { useId, useState } from 'react';
import { AlertCircle, Eye, EyeOff, Search } from 'lucide-react';

export function Field({ label, requerido, hint, error, htmlFor, className = '', children }) {
  return (
    <div className={`field ${className}`}>
      {label && (
        <label className="field__label" htmlFor={htmlFor}>
          {label}
          {requerido && <span className="req">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <span className="field__error" role="alert">
          <AlertCircle size={13} /> {error}
        </span>
      ) : (
        hint && <span className="field__hint">{hint}</span>
      )}
    </div>
  );
}

export function Input({ label, requerido, hint, error, className = '', campoClassName = '', ...props }) {
  const id = useId();
  return (
    <Field label={label} requerido={requerido} hint={hint} error={error} htmlFor={id} className={campoClassName}>
      <input
        id={id}
        className={`input ${error ? 'has-error' : ''} ${className}`}
        aria-invalid={Boolean(error)}
        {...props}
      />
    </Field>
  );
}

export function PasswordInput({ label, requerido, hint, error, campoClassName = '', ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} requerido={requerido} hint={hint} error={error} htmlFor={id} className={campoClassName}>
      <div className="input-icon">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={`input ${error ? 'has-error' : ''}`}
          style={{ paddingRight: '2.6rem' }}
          aria-invalid={Boolean(error)}
          {...props}
        />
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm input-icon__action"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          tabIndex={-1}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </Field>
  );
}

export function Select({ label, requerido, hint, error, opciones = [], placeholder, campoClassName = '', children, ...props }) {
  const id = useId();
  return (
    <Field label={label} requerido={requerido} hint={hint} error={error} htmlFor={id} className={campoClassName}>
      <select id={id} className={`select ${error ? 'has-error' : ''}`} aria-invalid={Boolean(error)} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor} disabled={o.disabled}>
            {o.etiqueta}
          </option>
        ))}
        {children}
      </select>
    </Field>
  );
}

export function Textarea({ label, requerido, hint, error, campoClassName = '', ...props }) {
  const id = useId();
  return (
    <Field label={label} requerido={requerido} hint={hint} error={error} htmlFor={id} className={campoClassName}>
      <textarea id={id} className={`textarea ${error ? 'has-error' : ''}`} aria-invalid={Boolean(error)} {...props} />
    </Field>
  );
}

export function Checkbox({ label, ...props }) {
  return (
    <label className="checkbox">
      <input type="checkbox" {...props} />
      {label}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Buscar…', label, campoClassName = 'field--grow' }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} className={campoClassName}>
      <div className="input-icon">
        <Search size={16} />
        <input
          id={id}
          type="search"
          className="input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
        />
      </div>
    </Field>
  );
}

export function Segmented({ opciones, valor, onChange, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          className={o.valor === valor ? 'is-active' : ''}
          onClick={() => onChange(o.valor)}
          aria-pressed={o.valor === valor}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}
