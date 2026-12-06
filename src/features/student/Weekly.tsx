import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Award, CalendarPlus, Paperclip, Undo2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { friendlyError, supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Alert, Badge, ProgressBar, SkeletonList } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { buildSlots, fmtDate, REQUIRED_WEEKS, slotKey, WEEKLY_LABEL, WEEKLY_TONE, type Slot } from '@/lib/utils';
import { useInternship, useMyFiles, useWeekly } from './data';
import { WeeklyEditor } from './WeeklyEditor';

const MAX_MONTHS = 24;

export default function Weekly() {
  const internship = useInternship(); const weekly = useWeekly(); const files = useMyFiles();
  const toast = useToast(); const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState<Slot | null>(null);
  const [busy, setBusy] = useState<'add' | 'remove' | null>(null);
  const lastMonth = useRef<HTMLElement | null>(null); const justAdded = useRef(false);
  const i = internship.data;
  const monthsAdded = i?.months_added ?? 0;
  const slots = useMemo(() => buildSlots(monthsAdded, true), [monthsAdded]);
  const requiredTotal = monthsAdded * REQUIRED_WEEKS;
  const byKey = useMemo(() => new Map((weekly.data ?? []).map((w) => [slotKey(w.month_no, w.week_no), w])), [weekly.data]);
  const counts = useMemo(() => {
    const m = new Map<string, { certs: number; docs: number }>();
    (files.data ?? []).forEach((f) => { if (!f.weekly_update_id) return; const c = m.get(f.weekly_update_id) ?? { certs: 0, docs: 0 }; if (f.kind === 'certificate') c.certs++; else c.docs++; m.set(f.weekly_update_id, c); });
    return m;
  }, [files.data]);

  // deep links: ?week=<id> (from notifications) or ?slot=<m>-<w>
  useEffect(() => {
    if (!weekly.data || !i) return;
    const wk = sp.get('week'); const sl = sp.get('slot');
    let target: Slot | undefined;
    if (wk) { const w = weekly.data.find((x) => x.id === wk); if (w) target = { idx: 0, month: w.month_no, week: w.week_no }; }
    else if (sl) { const [m, w] = sl.split('-').map(Number); if (m >= 1 && w >= 1 && w <= 6 && m <= monthsAdded) target = { idx: 0, month: m, week: w }; }
    if (target) { setOpen(target); setSp({}, { replace: true }); }
  }, [sp, weekly.data, i, monthsAdded, setSp]);

  useEffect(() => { if (justAdded.current) { justAdded.current = false; lastMonth.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, [monthsAdded]);

  const addMonth = async () => {
    setBusy('add');
    try {
      const { data, error } = await supabase.rpc('add_internship_month'); if (error) throw error;
      justAdded.current = true;
      await qc.invalidateQueries({ queryKey: ['internship'] });
      toast.success(`Month ${data} added — its weeks are ready`);
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  };
  const removeMonth = async () => {
    setBusy('remove');
    try { const { error } = await supabase.rpc('remove_internship_month'); if (error) throw error; await qc.invalidateQueries({ queryKey: ['internship'] }); toast.info('Last month removed'); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  };

  if (internship.isLoading || weekly.isLoading) return <div className="page"><SkeletonList n={5} /></div>;
  if (!i) return <div className="page"><div className="card"><EmptyState kind="calendar" title="Register your internship first" text="Once your internship is registered you can add months and fill in weekly updates." action={<Link to="/student/internship" className="btn btn-primary btn-sm">Register internship</Link>} /></div></div>;

  const submitted = (weekly.data ?? []).filter((w) => w.status !== 'draft' && w.week_no <= REQUIRED_WEEKS).length;
  const revision = (weekly.data ?? []).filter((w) => w.status === 'needs_revision').length;
  const months = Array.from({ length: monthsAdded }, (_, k) => k + 1);
  const lastEmpty = monthsAdded > 0 && !(weekly.data ?? []).some((w) => w.month_no === monthsAdded);

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Weekly updates</h2><p>Add a month and its weeks open straight away. Weeks 5 and 6 are optional extras.</p></div>
        <div className="row-wrap">
          {lastEmpty && <Button variant="ghost" size="sm" icon={<Undo2 />} loading={busy === 'remove'} onClick={removeMonth}>Remove Month {monthsAdded}</Button>}
          <Button icon={<CalendarPlus />} loading={busy === 'add'} disabled={monthsAdded >= MAX_MONTHS} onClick={addMonth}>Add Month {monthsAdded + 1}</Button>
        </div>
      </div>

      {monthsAdded > 0 && (
        <div className="card tight spread" style={{ flexWrap: 'wrap' }}>
          <div><b>{submitted}</b> <span className="muted">of {requiredTotal} weekly updates submitted</span></div>
          <div style={{ minWidth: 220, flex: '0 1 320px' }}><ProgressBar value={requiredTotal ? (submitted / requiredTotal) * 100 : 0} tone="accent" /></div>
        </div>
      )}
      {revision > 0 && <Alert kind="warn"><b>{revision} update{revision === 1 ? '' : 's'} need{revision === 1 ? 's' : ''} your attention.</b> Your mentor requested a revision — open the highlighted week to see their feedback.</Alert>}

      {monthsAdded === 0 ? (
        <div className="card"><EmptyState kind="calendar" title="No months added yet" text="Start with Month 1. You’ll get four weekly slots plus two optional extras, each with space for your report and certificates." action={<Button icon={<CalendarPlus />} loading={busy === 'add'} onClick={addMonth}>Add Month 1</Button>} /></div>
      ) : months.map((m) => (
        <section key={m} className="month-block" ref={m === monthsAdded ? lastMonth : undefined} style={{ scrollMarginTop: 12 }}>
          <div className="section-title" style={{ marginBottom: 0 }}><h3>Month {m}</h3><span className="muted small">{slots.filter((s) => s.month === m && (byKey.get(slotKey(s.month, s.week))?.status ?? 'draft') !== 'draft' && !s.optional).length}/4 submitted</span></div>
          <div className="week-grid">
            {slots.filter((s) => s.month === m).map((s) => {
              const w = byKey.get(slotKey(s.month, s.week)); const c = w ? counts.get(w.id) : undefined;
              return (
                <button key={s.idx} className={`week-card ${w?.status ?? 'none'}${s.optional ? ' optional' : ''}`} onClick={() => setOpen(s)} aria-label={`Month ${s.month} week ${s.week}`}>
                  <div className="spread"><span className="wk-num">Month {s.month}</span>
                    {w ? <Badge tone={WEEKLY_TONE[w.status]}>{WEEKLY_LABEL[w.status]}</Badge> : <Badge tone="b-mute">Not started</Badge>}
                  </div>
                  <div className="wk-title">Week {s.week}{s.optional && <span className="wk-opt">Optional</span>}</div>
                  <dl>
                    <dt>Submitted</dt><dd>{w?.submitted_at ? fmtDate(w.submitted_at) : '—'}</dd>
                    <dt>Certificates</dt><dd><span className="row" style={{ gap: 4, justifyContent: 'flex-end' }}><Award size={12} />{c?.certs ?? 0}</span></dd>
                    <dt>Documents</dt><dd><span className="row" style={{ gap: 4, justifyContent: 'flex-end' }}><Paperclip size={12} />{c?.docs ?? 0}</span></dd>
                    {w && w.revision_no > 1 && <><dt>Revisions</dt><dd>{w.revision_no - 1}</dd></>}
                  </dl>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {open && <WeeklyEditor slot={open} row={byKey.get(slotKey(open.month, open.week))} onClose={() => setOpen(null)} />}
    </div>
  );
}
