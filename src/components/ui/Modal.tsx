import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from '@/lib/utils';

interface Props {
  title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl'; drawer?: boolean; dismissable?: boolean;
}

export function Modal({ title, subtitle, onClose, children, footer, size = 'md', drawer, dismissable = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && dismissable) onClose(); };
    window.addEventListener('keydown', onKey);
    const first = ref.current?.querySelector<HTMLElement>('[autofocus], input, textarea, select, button:not([aria-label="Close"])');
    first?.focus();
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose, dismissable]);

  return createPortal(
    <div className={cx('overlay', drawer && 'drawer-overlay')} onMouseDown={(e) => { if (e.target === e.currentTarget && dismissable) onClose(); }}>
      <div ref={ref} className={cx(drawer ? 'drawer' : 'modal', !drawer && size !== 'md' && size)} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="modal-head">
          <div className="grow"><h3>{title}</h3>{subtitle && <p className="muted small" style={{ marginTop: 4 }}>{subtitle}</p>}</div>
          {dismissable && <button className="icon-btn" style={{ width: 36, height: 36 }} onClick={onClose} aria-label="Close"><X size={18} /></button>}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
