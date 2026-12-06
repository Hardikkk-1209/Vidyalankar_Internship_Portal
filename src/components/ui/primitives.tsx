import { useId, type ReactNode, type InputHTMLAttributes, type TextareaHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { cx, initials, tone } from '@/lib/utils';

/* ---------- display ---------- */
export function Badge({ tone: t = 'b-mute', children, plain }: { tone?: string; children: ReactNode; plain?: boolean }) {
  return <span className={cx('badge', t, plain && 'plain')}>{children}</span>;
}

export function Avatar({ name, id, size }: { name?: string | null; id?: string | null; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={cx('avatar', size, tone(id ?? name))} aria-hidden>{initials(name)}</span>;
}

export function ProgressBar({ value, tone: t }: { value: number; tone?: 'accent' | 'ok' }) {
  const v = Math.max(0, Math.min(100, value));
  return <div className={cx('progress', t)} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${v}%` }} /></div>;
}

export function Ring({ value, size = 132, stroke = 12, label, sub }: { value: number; size?: number; stroke?: number; label?: ReactNode; sub?: ReactNode }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const v = Math.max(0, Math.min(100, value));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--panel-3)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--brand)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.7,.2,1)' }} />
      </svg>
      <div className="ring-label"><b>{label ?? `${Math.round(v)}%`}</b>{sub && <span>{sub}</span>}</div>
    </div>
  );
}

export function Skeleton({ h = 16, w = '100%', r }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} aria-hidden />;
}
export function SkeletonCards({ n = 4, h = 124 }: { n?: number; h?: number }) {
  return <div className="grid cols-4">{Array.from({ length: n }, (_, i) => <Skeleton key={i} h={h} r={24} />)}</div>;
}
export function SkeletonList({ n = 4 }: { n?: number }) {
  return <div className="stack-sm">{Array.from({ length: n }, (_, i) => <Skeleton key={i} h={64} r={16} />)}</div>;
}

export function StatCard({ tint, icon, label, value, sub, text, to, onClick }: {
  tint: 'lav' | 'mint' | 'peach' | 'sky' | 'butter' | 'rose'; icon: ReactNode; label: string; value?: ReactNode; sub?: ReactNode; text?: ReactNode; to?: string; onClick?: () => void;
}) {
  const body = (
    <>
      <div className="stat-top"><span className="stat-ico">{icon}</span>{label}</div>
      <div>
        {text !== undefined ? <div className="stat-text">{text}</div> : <div className="stat-num mono">{value}</div>}
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </>
  );
  if (onClick) return <button className={cx('stat', `tint-${tint}`)} onClick={onClick} style={{ textAlign: 'left' }}>{body}</button>;
  return <div className={cx('stat', `tint-${tint}`)} data-to={to}>{body}</div>;
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  const I = kind === 'ok' ? CheckCircle2 : kind === 'bad' ? AlertCircle : kind === 'warn' ? AlertTriangle : Info;
  return <div className={cx('alert', kind)} role={kind === 'bad' ? 'alert' : undefined}><I size={18} /><div>{children}</div></div>;
}

export function KV({ items }: { items: [string, ReactNode][] }) {
  return <dl className="kv">{items.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v ?? '—'}</dd></div>)}</dl>;
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} className={cx('tab', value === t.value && 'on')} onClick={() => onChange(t.value)}>
          {t.label}{t.count ? <span className="count">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button key={o.value} className={cx('chip', value === o.value && 'on')} onClick={() => onChange(o.value)} aria-pressed={value === o.value}>
          {o.label}{o.count !== undefined && <span className="count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="switch" onClick={() => onChange(!checked)} />;
}

export function Pager({ page, pages, onPage, total, label = 'results' }: { page: number; pages: number; onPage: (p: number) => void; total: number; label?: string }) {
  if (pages <= 1) return <div className="pager"><span className="muted small">{total} {label}</span></div>;
  return (
    <div className="pager">
      <span className="muted small">{total} {label}</span>
      <div className="row">
        <button className="cal-nav" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <span className="small strong mono">{page} / {pages}</span>
        <button className="cal-nav" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}

/* ---------- form fields ---------- */
interface FieldProps { label: string; hint?: string; error?: string | null; children: (id: string) => ReactNode }
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <span className="err" role="alert">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}
export function TextField({ label, hint, error, className, ...rest }: { label: string; hint?: string; error?: string | null } & InputHTMLAttributes<HTMLInputElement>) {
  return <Field label={label} hint={hint} error={error}>{(id) => <input id={id} className={cx('input', error && 'invalid', className)} {...rest} />}</Field>;
}
export function AreaField({ label, hint, error, ...rest }: { label: string; hint?: string; error?: string | null } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <Field label={label} hint={hint} error={error}>{(id) => <textarea id={id} className="textarea" {...rest} />}</Field>;
}
export function SelectField({ label, hint, error, children, ...rest }: { label: string; hint?: string; error?: string | null; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  return <Field label={label} hint={hint} error={error}>{(id) => <select id={id} className="select" {...rest}>{children}</select>}</Field>;
}
