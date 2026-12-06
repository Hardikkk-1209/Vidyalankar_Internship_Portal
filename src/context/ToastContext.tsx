import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

type Kind = 'ok' | 'bad' | 'info';
interface T { id: number; kind: Kind; msg: string }
interface Api { success: (m: string) => void; error: (m: string) => void; info: (m: string) => void }
const Ctx = createContext<Api>({ success() {}, error() {}, info() {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const id = useRef(0);
  const dismiss = useCallback((i: number) => setItems((l) => l.filter((t) => t.id !== i)), []);
  const push = useCallback((kind: Kind, msg: string) => {
    const i = ++id.current;
    setItems((l) => [...l.slice(-3), { id: i, kind, msg }]);
    setTimeout(() => dismiss(i), kind === 'bad' ? 7000 : 4200);
  }, [dismiss]);
  const api = useMemo<Api>(() => ({ success: (m) => push('ok', m), error: (m) => push('bad', m), info: (m) => push('info', m) }), [push]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'ok' ? <CheckCircle2 size={18} /> : t.kind === 'bad' ? <AlertCircle size={18} /> : <Info size={18} />}
            <span>{t.msg}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss"><X size={16} /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);
