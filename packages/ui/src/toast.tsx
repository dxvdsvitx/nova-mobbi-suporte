import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type ToastTone = 'success' | 'danger' | 'info';
type ToastRecord = { id: number; message: string; tone: ToastTone };
type ToastActions = { success: (message: string) => void; error: (message: string) => void; info: (message: string) => void; dismiss: (id: number) => void };
const ToastContext = createContext<ToastActions | null>(null);
let nextToastId = 0;
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const show = useCallback((message: string, tone: ToastTone) => {
    setToasts(previous => [...previous.slice(-2), { id: ++nextToastId, message, tone }]);
  }, []);
  const dismiss = useCallback((id: number) => setToasts(previous => previous.filter(toast => toast.id !== id)), []);
  const actions = useMemo(() => ({ success: (s: string) => show(s, 'success'), error: (s: string) => show(s, 'danger'), info: (s: string) => show(s, 'info'), dismiss }), [show, dismiss]);
  useEffect(() => {
    if (!toasts.length) return;
    const id = window.setTimeout(() => dismiss(toasts[0].id), toasts[0].tone === 'danger' ? 6500 : 4500);
    return () => window.clearTimeout(id);
  }, [toasts, dismiss]);
  return <ToastContext.Provider value={actions}>{children}
    {typeof document !== 'undefined' && createPortal(<div className="mb-toast-viewport" aria-label="Mensagens do sistema">
      {toasts.map(toast => <div key={toast.id} className={`mb-toast mb-toast--${toast.tone}`} role={toast.tone === 'danger' ? 'alert' : 'status'}>
        <span>{toast.message}</span><button type="button" onClick={() => dismiss(toast.id)} aria-label="Dispensar mensagem">×</button>
      </div>)}
    </div>, document.body)}
  </ToastContext.Provider>;
}
export function useToast(): ToastActions {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast requer ToastProvider.');
  return context;
}
