import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';

interface Opts { title: string; message: ReactNode; confirmLabel?: string; danger?: boolean }
const Ctx = createContext<(o: Opts) => Promise<boolean>>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<Opts | null>(null);
  const resolver = useRef<(v: boolean) => void>();
  const confirm = useCallback((o: Opts) => new Promise<boolean>((res) => { resolver.current = res; setOpts(o); }), []);
  const close = (v: boolean) => { resolver.current?.(v); setOpts(null); };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      {opts && (
        <Modal size="sm" title={opts.title} onClose={() => close(false)}
          footer={<>
            <Button variant="ghost" onClick={() => close(false)}>Cancel</Button>
            <Button variant={opts.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>{opts.confirmLabel ?? 'Confirm'}</Button>
          </>}>
          <div className="muted">{opts.message}</div>
        </Modal>
      )}
    </Ctx.Provider>
  );
}
export const useConfirm = () => useContext(Ctx);
