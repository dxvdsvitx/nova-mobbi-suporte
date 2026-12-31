import { forwardRef, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ReactNode, type TableHTMLAttributes } from 'react';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'soft' | 'danger';
  full?: boolean;
  labelFull?: boolean;
  loading?: boolean;
  loadingLabel?: string;
};

/** Protege contra envios repetidos enquanto a ação assíncrona está em andamento. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', full, labelFull = false, loading = false, loadingLabel, disabled, onClick, type = 'button', className = '', children, ...props }, ref
) {
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const isBusy = loading || pending;
  return <button ref={ref} type={type} {...props}
    className={`mb-button mb-button--${variant}${full ? ' mb-button--full' : ''}${labelFull ? ' mb-button--label-full' : ''} ${className}`.trim()}
    disabled={disabled || isBusy} aria-busy={isBusy || undefined}
    onClick={event => {
      if (pendingRef.current || loading || disabled) { event.preventDefault(); return; }
      if (!onClick) return;
      // Proteção contra clique duplo para handlers que retornam Promise.
      pendingRef.current = true;
      try {
        const result: unknown = onClick(event);
        if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
          setPending(true);
          Promise.resolve(result).catch(() => undefined).finally(() => { pendingRef.current = false; setPending(false); });
        } else { pendingRef.current = false; }
      } catch (error) { pendingRef.current = false; throw error; }
    }}>
    <span className="mb-button__label">{isBusy && !className.includes('mb-icon-button') ? (loadingLabel || 'Processando…') : children}</span>
  </button>;
});

/** Ação global de continuar a edição sem descartar dados; aparência lavanda homologada. */
export type ContinueEditingButtonProps = Omit<ButtonProps, 'variant' | 'children'>;
export const ContinueEditingButton = forwardRef<HTMLButtonElement, ContinueEditingButtonProps>(function ContinueEditingButton(props, ref) {
  return <Button {...props} ref={ref} variant="soft">Continuar editando</Button>;
});

export type IconButtonProps = Omit<ButtonProps, 'children' | 'full' | 'loadingLabel'> & { label: string; children: ReactNode };
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, className = '', variant: _variant, children, type = 'button', ...props }, ref
) {
  return <Button {...props} ref={ref} type={type} variant="quiet" aria-label={label} title={props.title ?? label}
    className={`mb-icon-button ${className}`.trim()}>{children}</Button>;
});

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  id?: string;
  label: string;
  hint?: string;
  trailing?: ReactNode;
  error?: string;
};
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, id, hint, trailing, error, className = '', ...props }, ref
) {
  const randomId = useId();
  const inputId = id || randomId;
  return <div className="mb-field">
    <label htmlFor={inputId} className="mb-field__label">{label}{props.required && <span className="mb-field__required" aria-hidden="true"> *</span>}</label>
    <div className={`mb-field__control${error ? ' mb-field__control--error' : ''} ${className}`.trim()}>
      <input {...props} ref={ref} id={inputId} className="mb-field__input" aria-invalid={Boolean(error)}
        aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}/>
      {trailing && <div className="mb-field__trailing">{trailing}</div>}
    </div>
    {error && <p className="mb-field__error" id={`${inputId}-error`}>{error}</p>}
    {!error && hint && <p className="mb-field__hint" id={`${inputId}-hint`}>{hint}</p>}
  </div>;
});

export type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> & {
  label: string; id?: string; hint?: string; error?: string;
  placeholder?: string;
  options: ReadonlyArray<{value:string;label:string}>;
};
export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { label, id, hint, error, options, placeholder, className = '', required, ...props }, ref
) {
  const randomId = useId(); const inputId = id || randomId;
  return <div className="mb-field">
    <label htmlFor={inputId} className="mb-field__label">{label}{required && <span className="mb-field__required" aria-hidden="true"> *</span>}</label>
    <div className={`mb-field__control${error ? ' mb-field__control--error' : ''} ${className}`.trim()}>
      <select {...props} ref={ref} id={inputId} required={required} className="mb-field__input mb-field__select"
        aria-invalid={Boolean(error)} aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}>
        {placeholder != null && <option value="">{placeholder}</option>}
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
    {error && <p className="mb-field__error" id={`${inputId}-error`}>{error}</p>}
    {!error && hint && <p className="mb-field__hint" id={`${inputId}-hint`}>{hint}</p>}
  </div>;
});

export type TextAreaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'children'> & {
  label:string; id?:string; error?:string; hint?:string;
};
export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaFieldProps>(function TextAreaField(
  {label,id,error,hint,className='',required,...props},ref
) {
  const randomId=useId(); const inputId=id || randomId;
  return <div className="mb-field">
    <label htmlFor={inputId} className="mb-field__label">{label}{required && <span className="mb-field__required" aria-hidden="true"> *</span>}</label>
    <div className={`mb-field__control mb-field__control--textarea${error?' mb-field__control--error':''} ${className}`.trim()}>
      <textarea {...props} ref={ref} id={inputId} required={required} className="mb-field__input mb-field__textarea"
        aria-invalid={Boolean(error)} aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined} />
    </div>
    {error && <p className="mb-field__error" id={`${inputId}-error`}>{error}</p>}
    {!error && hint && <p className="mb-field__hint" id={`${inputId}-hint`}>{hint}</p>}
  </div>;
});

export type CheckboxFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> & { label:string };
export const CheckboxField = forwardRef<HTMLInputElement, CheckboxFieldProps>(function CheckboxField(
  {label,className='',id,...props},ref
) {
  const randomId=useId(); const inputId=id || randomId;
  return <label htmlFor={inputId} className={`mb-checkbox ${className}`.trim()}>
    <input {...props} ref={ref} id={inputId} type="checkbox" className="mb-checkbox__input" />
    <span>{label}</span>
  </label>;
});

export function ValidationSummary({ children }: { children: ReactNode }) {
  return <div className="mb-validation-summary" role="alert">{children}</div>;
}
export function InlineNotice({ tone = 'info', children }: { tone?: 'info' | 'danger' | 'success'; children: ReactNode }) {
  return <div className={`mb-inline-notice mb-inline-notice--${tone}`}>{children}</div>;
}
export function SectionHeader({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return <div className="mb-section-header"><h2>{children}</h2>{aside && <div>{aside}</div>}</div>;
}
export function StatusBadge({ tone = 'neutral', children }: { tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info'; children: ReactNode }) {
  return <span className={`mb-status mb-status--${tone}`}>{children}</span>;
}
/** Identidade visual global dos planos Mobbi. NÃO altera permissões ou a matriz comercial. */
export type PlanTier = 'essencial' | 'plus' | 'pro';
export function PlanBadge({ plan, className = '' }: { plan?: string | null; className?: string }) {
  const tier: PlanTier | null = plan === 'essencial' || plan === 'plus' || plan === 'pro' ? plan : null;
  const label = tier === 'essencial' ? 'Essencial' : tier === 'plus' ? 'Plus' : tier === 'pro' ? 'Pro' : 'Plano a definir';
  return <span className={`mb-plan-badge mb-plan-badge--${tier ?? 'unset'} ${className}`.trim()}>
    {tier === 'plus' && <svg className="mb-plan-badge__gem" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 4h11L22 9.6 12 21 2 9.6 6.5 4Z"/><path d="M2 9.6h20M6.5 4l-1 5.6L12 21l6.5-11.4L17.5 4"/>
    </svg>}
    {tier === 'pro' && <svg className="mb-plan-badge__gem" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.5 14.6 9.4 21.5 12l-6.9 2.6L12 21.5l-2.6-6.9L2.5 12l6.9-2.6L12 2.5Z"/>
    </svg>}
    <span>{label}</span>
  </span>;
}
export function DataTable({ children, className = '', ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return <div className="mb-table-scroll" tabIndex={0} role="region" aria-label={props['aria-label'] || 'Tabela'}>
    <table {...props} className={`mb-table ${className}`.trim()}>{children}</table>
  </div>;
}
