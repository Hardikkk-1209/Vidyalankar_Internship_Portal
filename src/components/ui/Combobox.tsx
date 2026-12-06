import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2, Search } from 'lucide-react';
import { cx, norm } from '@/lib/utils';
import { useOutside } from '@/lib/hooks';

export interface ComboOption { value: string; label: string; hint?: string; disabled?: boolean }

interface Props {
  label: string; options: ComboOption[]; value: string; onChange: (v: string) => void;
  placeholder?: string; disabled?: boolean; loading?: boolean; error?: string | null; hint?: string;
  emptyText?: string; disabledText?: string; searchPlaceholder?: string;
}

/** Searchable single-select. Keyboard: ↑ ↓ Enter Esc. Works with touch (large rows, no hover needed). */
export function Combobox({ label, options, value, onChange, placeholder = 'Select…', disabled, loading, error, hint, emptyText = 'No matches', disabledText, searchPlaceholder = 'Search by name' }: Props) {
  const id = useId(); const wrap = useRef<HTMLDivElement>(null); const list = useRef<HTMLUListElement>(null); const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false); const [term, setTerm] = useState(''); const [cursor, setCursor] = useState(0);
  const close = () => { setOpen(false); setTerm(''); };
  useOutside(wrap, close, open);

  const shown = useMemo(() => { const t = norm(term); return t ? options.filter((o) => norm(o.label).includes(t)) : options; }, [options, term]);
  const selected = options.find((o) => o.value === value);
  useEffect(() => { setCursor(0); }, [term, open]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [cursor]);
  useEffect(() => { if (disabled) close(); }, [disabled]);

  const pick = (o: ComboOption | undefined) => { if (!o || o.disabled) return; onChange(o.value); close(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(shown.length - 1, c + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[cursor]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  };

  return (
    <div className="field" ref={wrap}>
      <label htmlFor={id}>{label}</label>
      <div className={cx('combo', open && 'open', disabled && 'disabled', error && 'invalid')}>
        <button id={id} type="button" className="combo-btn" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`}
          onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}>
          <span className={cx('combo-val', !selected && 'ph')}>{selected ? selected.label : disabled && disabledText ? disabledText : placeholder}</span>
          {loading ? <Loader2 size={16} className="spin" /> : <ChevronDown size={16} />}
        </button>
        {open && (
          <div className="combo-pop">
            <div className="combo-search"><Search size={15} /><input ref={input} value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={onKey} placeholder={searchPlaceholder} aria-label={searchPlaceholder} role="combobox" aria-expanded aria-controls={`${id}-list`} /></div>
            <ul ref={list} id={`${id}-list`} role="listbox" className="combo-list" aria-label={label}>
              {loading ? <li className="combo-empty"><Loader2 size={15} className="spin" /> Loading…</li>
                : shown.length === 0 ? <li className="combo-empty">{options.length === 0 ? emptyText : `No match for “${term}”`}</li>
                : shown.map((o, i) => (
                  <li key={o.value} role="option" aria-selected={o.value === value} aria-disabled={o.disabled} data-active={i === cursor}
                    className={cx('combo-opt', i === cursor && 'active', o.disabled && 'off', o.value === value && 'sel')}
                    onMouseEnter={() => setCursor(i)} onClick={() => pick(o)}>
                    <span className="grow"><span className="combo-label">{o.label}</span>{o.hint && <span className="combo-hint">{o.hint}</span>}</span>
                    {o.value === value && <Check size={15} />}
                  </li>))}
            </ul>
          </div>
        )}
      </div>
      {error ? <span className="err" role="alert">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}
