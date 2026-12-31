import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button, ContinueEditingButton, IconButton, InlineNotice, TextField, ValidationSummary } from './primitives';

type ModalLayer = {
  node: HTMLElement | null;
  owner: string | null;
  acquire: (id: string) => void;
  release: (id: string) => void;
};
const ModalContext = createContext<ModalLayer | null>(null);

/** Um único portal e uma única camada modal por árvore Web/Core. */
export function ModalProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [owner, setOwner] = useState<string | null>(null);
  const acquire = useCallback((id: string) => setOwner(previous => previous ?? id), []);
  const release = useCallback((id: string) => setOwner(previous => previous === id ? null : previous), []);
  useLayoutEffect(() => {
    const element = document.createElement('div');
    element.id = 'mobbi-modal-root';
    document.body.appendChild(element);
    setNode(element);
    return () => { element.remove(); };
  }, []);
  return <ModalContext.Provider value={{ node, owner, acquire, release }}>{children}</ModalContext.Provider>;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
export function Modal({ open, title, children, footer, headerActions, headerContent, onRequestClose, busy = false, returnFocusRef, className = '' }: {
  open: boolean;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  headerActions?: ReactNode;
  headerContent?: ReactNode;
  onRequestClose: () => void;
  busy?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const layer = useContext(ModalContext);
  if (!layer) throw new Error('Modal requer ModalProvider.');
  const id = useId();
  const headingId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onRequestClose);
  const busyRef = useRef(busy);
  closeRef.current = onRequestClose;
  busyRef.current = busy;
  useLayoutEffect(() => {
    if (!open) return;
    origin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    layer.acquire(id);
    return () => {
      layer.release(id);
      // Referência explícita para casos em que a ação veio de um popover desmontado.
      queueMicrotask(() => {
        const target = returnFocusRef?.current?.isConnected ? returnFocusRef.current : origin.current;
        if (target?.isConnected) target.focus();
      });
    };
  }, [open, id, layer.acquire, layer.release, returnFocusRef]);
  const active = open && layer.owner === id && Boolean(layer.node);
  useEffect(() => {
    if (!active) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = dialogRef.current;
    const first = dialog?.querySelector<HTMLElement>('[autofocus], input:not([disabled]), textarea:not([disabled]), select:not([disabled])') ?? dialog?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? dialog)?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation(); event.preventDefault();
        if (!busyRef.current) closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const elements = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(element => element.getClientRects().length > 0);
      if (!elements.length) { event.preventDefault(); dialog.focus(); return; }
      const firstElement = elements[0];
      const lastElement = elements[elements.length - 1];
      if (event.shiftKey && (document.activeElement === firstElement || !dialog.contains(document.activeElement))) { event.preventDefault(); lastElement.focus(); }
      else if (!event.shiftKey && (document.activeElement === lastElement || !dialog.contains(document.activeElement))) { event.preventDefault(); firstElement.focus(); }
    };
    document.addEventListener('keydown', keydown, true);
    return () => { document.body.style.overflow = originalOverflow; document.removeEventListener('keydown', keydown, true); };
  }, [active]);
  if (!active || !layer.node) return null;
  return createPortal(<div className="mb-modal-backdrop" data-mobbi-modal-backdrop="true">
    <section ref={dialogRef} className={`mb-modal ${title==='Alterações não salvas'?'mb-modal--unsaved':''} ${className}`.trim()} role="dialog" aria-modal="true" aria-label={headerContent ? title : undefined} aria-labelledby={headerContent ? undefined : headingId} tabIndex={-1}>
      <header className="mb-modal__header">{headerContent ? <div className="mb-modal__header-content">{headerContent}</div> : <h2 id={headingId}>{title}</h2>}
        {headerActions && <div className="mb-modal__header-actions">{headerActions}</div>}
        <IconButton label="Fechar" disabled={busy} onClick={onRequestClose}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 5 19 19M19 5 5 19"/></svg></IconButton>
      </header>
      <div className="mb-modal__body">{children}</div>
      {footer && <footer className="mb-modal__footer">{footer}</footer>}
    </section>
  </div>, layer.node);
}

export function ConfirmDialog({ open, title, message, target, criticalName, destructive = false, confirmLabel = 'Confirmar',
  onConfirm, onCancel, returnFocusRef, confirmDisabled = false, errorMessage }: {
    open: boolean; title: string; message: ReactNode; target?: string; criticalName?: string;
    destructive?: boolean; confirmLabel?: string; confirmDisabled?: boolean; errorMessage?: string;
    onConfirm: () => Promise<void> | void;
    onCancel: () => void; returnFocusRef?: RefObject<HTMLElement | null>;
  }) {
  const [typedName, setTypedName] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setTypedName(''); setError(''); } }, [open]);
  const canConfirm = !confirmDisabled && (!criticalName || typedName.trim() === criticalName);
  async function confirm() {
    if (!canConfirm || pendingRef.current) return;
    pendingRef.current = true; setBusy(true); setError('');
    try { await onConfirm(); }
    catch { setError('Não foi possível concluir a operação. Tente novamente.'); }
    finally { pendingRef.current = false; setBusy(false); }
  }
  return <Modal open={open} title={title} onRequestClose={onCancel} busy={busy} returnFocusRef={returnFocusRef}
    footer={<><Button variant="secondary" disabled={busy} onClick={onCancel}>Cancelar</Button>
      <Button variant={destructive ? 'danger' : 'primary'} loading={busy} loadingLabel="Confirmando..." disabled={!canConfirm} onClick={() => void confirm()}>{confirmLabel}</Button></>}>
    {(errorMessage || error) && <ValidationSummary>{errorMessage || error}</ValidationSummary>}
    {target && <div className="mb-modal__target"><span>Registro selecionado</span><strong>{target}</strong></div>}
    <InlineNotice tone={destructive ? 'danger' : 'info'}>{message}</InlineNotice>
    {criticalName && <TextField label={`Digite “${criticalName}” para confirmar`} value={typedName} onChange={e => setTypedName(e.target.value)} autoComplete="off" />}
  </Modal>;
}

export function UnsavedChangesDialog({ open, onSave, onDiscard, onContinue, saving = false, error }: {
  open: boolean; onSave: () => void | Promise<void>; onDiscard: () => void; onContinue: () => void;
  saving?: boolean; error?: string;
}) {
  return <Modal open={open} title="Alterações não salvas" busy={saving} onRequestClose={onContinue}
    footer={<><ContinueEditingButton disabled={saving} onClick={onContinue} />
      <Button variant="danger" disabled={saving} onClick={onDiscard}>Descartar</Button>
      <Button loading={saving} loadingLabel="Salvando..." onClick={onSave}>Salvar</Button></>}>
    {error && <ValidationSummary>{error}</ValidationSummary>}
    <InlineNotice>Você alterou informações que ainda não foram salvas. Escolha como deseja continuar.</InlineNotice>
  </Modal>;
}
