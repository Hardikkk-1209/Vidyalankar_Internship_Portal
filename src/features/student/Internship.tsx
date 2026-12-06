import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Briefcase, CalendarRange, Pencil } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Alert, Badge, KV, ProgressBar, Ring, SkeletonList } from '@/components/ui/primitives';
import { FileList, FileUploader } from '@/components/ui/FileUI';
import { buildSlots, durationLabel, fmtDate, INTERNSHIP_LABEL, INTERNSHIP_TONE, internshipPhase, progressPct, slotKey, today, WEEKLY_LABEL } from '@/lib/utils';
import { InternshipForm } from './InternshipForm';
import { useInternship, useMentor, useMyFiles, useWeekly } from './data';

export default function InternshipPage() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const internship = useInternship(); const mentor = useMentor(); const weekly = useWeekly(); const files = useMyFiles();
  const [editing, setEditing] = useState(false);
  const i = internship.data;
  const slots = useMemo(() => buildSlots(i?.months_added ?? 0), [i]);
  const byKey = useMemo(() => new Map((weekly.data ?? []).map((w) => [slotKey(w.month_no, w.week_no), w])), [weekly.data]);

  if (internship.isLoading) return <div className="page"><SkeletonList n={4} /></div>;

  if (!i) {
    return (
      <div className="page" style={{ maxWidth: 820 }}>
        <div className="page-head"><div><h2>Register your internship</h2><p>Tell us where you’re interning and who your mentor is. It takes a minute.</p></div></div>
        <div className="card"><InternshipForm onDone={() => qc.invalidateQueries({ queryKey: ['internship'] })} /></div>
      </div>
    );
  }

  const phase = internshipPhase(i.start_date, i.end_date);
  const docs = (files.data ?? []).filter((f) => f.kind === 'internship_doc');
  const offer = (files.data ?? []).find((f) => f.kind === 'offer_letter');
  const months = [...new Set(slots.map((s) => s.month))];
  const submitted = (weekly.data ?? []).filter((w) => w.status !== 'draft').length;
  const pct = progressPct(i.start_date, i.end_date);
  const m = mentor.data;

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>{i.company_name}</h2><p>{i.domain} internship</p></div>
        <div className="row-wrap"><Badge tone={INTERNSHIP_TONE[phase]}>{INTERNSHIP_LABEL[phase]}</Badge><Button variant="soft" icon={<Pencil />} onClick={() => setEditing(true)}>Edit details</Button></div>
      </div>

      {m?.assignment?.status === 'pending' && <Alert kind="info">Your mentor <b>{i.mentor_name}</b> is saved against your internship, but their mentor account hasn’t been linked yet. You can keep submitting updates — they’ll see everything once it is.</Alert>}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr)' }}>
        <div className="card">
          <div className="card-head"><h3>Internship details</h3><Briefcase size={18} className="faint" /></div>
          <KV items={[
            ['Company', i.company_name], ['Domain', i.domain],
            ['Mentor', m?.mentor ? <>{m.mentor.full_name} <span className="muted small">· {m.mentor.email}{m.mentor.department ? ` · ${m.mentor.department}` : ''}</span></> : <>{i.mentor_name} <span className="muted small">{i.department_code ? `· ${i.department_code} ` : ''}<Badge tone="b-warn">Account not linked yet</Badge></span></>],
            ['Start date', fmtDate(i.start_date)], ['End date', fmtDate(i.end_date)], ['Duration', durationLabel(i.start_date, i.end_date)],
            ['Offer letter', offer ? <FileList files={[offer]} /> : <span className="muted small">Not uploaded — add it with “Edit details”.</span>],
            ['Status', INTERNSHIP_LABEL[phase]], ['Branch / roll no.', [profile?.branch, profile?.roll_number].filter(Boolean).join(' · ') || '—'],
          ]} />
        </div>
        <div className="card">
          <div className="card-head"><h3>Progress</h3><CalendarRange size={18} className="faint" /></div>
          <div className="row" style={{ gap: 22, flexWrap: 'wrap' }}>
            <Ring value={pct} size={120} sub="elapsed" />
            <div className="grow stack-sm" style={{ minWidth: 150 }}>
              <div className="spread small"><span className="muted">Weekly updates</span><b className="mono">{submitted}/{slots.length}</b></div>
              <ProgressBar value={slots.length ? (submitted / slots.length) * 100 : 0} tone="accent" />
              <p className="xs muted">{phase === 'upcoming' ? `Starts ${fmtDate(i.start_date)}` : phase === 'completed' ? 'Internship period has ended' : `${Math.max(0, Math.ceil((+new Date(i.end_date) - +today()) / 864e5))} days left`}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h3>Timeline</h3><span className="muted small">{months.length ? `${months.length} month${months.length === 1 ? '' : 's'} added · 4 weekly updates each` : 'No months added yet'}</span></div>
        <div className="stack">
          <div className="spread small muted"><span>{fmtDate(i.start_date)}</span><span>{fmtDate(i.end_date)}</span></div>
          <div style={{ position: 'relative' }}>
            <ProgressBar value={pct} />
            {phase === 'active' && <span style={{ position: 'absolute', left: `calc(${pct}% - 7px)`, top: -3, width: 15, height: 15, borderRadius: '50%', background: 'var(--accent)', border: '3px solid var(--panel)' }} title="Today" />}
          </div>
          {months.length === 0 && <p className="muted small">Add your first month from the <Link to="/student/weekly" className="link-btn">Weekly updates</Link> page.</p>}
          {months.map((mo) => (
            <div key={mo} className="spread" style={{ gap: 18, flexWrap: 'wrap' }}>
              <div><b>Month {mo}</b></div>
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                {slots.filter((s) => s.month === mo).map((s) => {
                  const w = byKey.get(slotKey(s.month, s.week));
                  return <Badge key={s.idx} tone={w ? (w.status === 'reviewed' ? 'b-ok' : w.status === 'needs_revision' ? 'b-warn' : w.status === 'pending_review' ? 'b-info' : 'b-brand') : 'b-mute'}>Week {s.week}: {w ? WEEKLY_LABEL[w.status] : 'Not started'}</Badge>;
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><div><h3>Internship documents</h3><p className="muted small">NOC, completion letter, certificates of joining — anything your mentor should have on record.</p></div></div>
        <FileUploader ownerId={profile!.id} bucket="student-certificates" kind="internship_doc" ensureParent={async () => ({ internship_id: i.id })} files={docs}
          onChanged={() => qc.invalidateQueries({ queryKey: ['files'] })} title="Drop internship documents here" />
      </div>

      {editing && <Modal title="Edit internship details" size="lg" onClose={() => setEditing(false)}><InternshipForm internship={i} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} /></Modal>}
    </div>
  );
}
