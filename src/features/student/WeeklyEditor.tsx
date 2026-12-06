import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Download, FileClock, Save, Send } from 'lucide-react';
import { fetchAll, friendlyError, q, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/Confirm';
import { Modal } from '@/components/ui/Modal';
import { Alert, AreaField, Badge } from '@/components/ui/primitives';
import { FileUploader } from '@/components/ui/FileUI';
import { downloadBlob } from '@/lib/csv';
import { fmtDate, fmtDateTime, REVIEW_LABEL, REVIEW_TONE, WEEKLY_LABEL, WEEKLY_TONE, type Slot } from '@/lib/utils';
import type { MentorReview, UploadedFile, WeeklyRevision, WeeklyUpdate } from '@/lib/types';
import { useInternship, useMentor } from './data';

const FIELDS = [
  { k: 'work_completed', label: 'Work completed', hint: 'What did you accomplish this week? Be specific.', rows: 6, required: true },
  { k: 'tasks_performed', label: 'Tasks performed', hint: 'List the individual tasks, tools or modules you worked on.', rows: 4 },
  { k: 'skills_learned', label: 'Skills learned', hint: 'New technologies, techniques or soft skills.', rows: 3 },
  { k: 'challenges', label: 'Challenges faced', hint: 'Anything that blocked you, and how you handled it.', rows: 3 },
] as const;
type FieldKey = (typeof FIELDS)[number]['k'];

export function WeeklyEditor({ slot, row, onClose }: { slot: Slot; row?: WeeklyUpdate; onClose: () => void }) {
  const { profile } = useAuth();
  const toast = useToast(); const confirm = useConfirm(); const qc = useQueryClient();
  const internship = useInternship().data; const mentor = useMentor().data;
  const [current, setCurrent] = useState<WeeklyUpdate | undefined>(row);
  const [text, setText] = useState<Record<FieldKey, string>>({
    work_completed: row?.work_completed ?? '', tasks_performed: row?.tasks_performed ?? '', skills_learned: row?.skills_learned ?? '', challenges: row?.challenges ?? '',
  });
  const [busy, setBusy] = useState<'draft' | 'submit' | 'pdf' | null>(null);
  const [errs, setErrs] = useState<Partial<Record<FieldKey, string>>>({});
  useEffect(() => { setCurrent(row); }, [row]);

  const editable = !current || current.status === 'draft' || current.status === 'needs_revision';
  const id = current?.id;

  const files = useQuery({
    queryKey: ['week-files', id], enabled: !!id,
    queryFn: () => fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').eq('weekly_update_id', id!).order('created_at').range(a, b)),
  });
  const history = useQuery({
    queryKey: ['week-history', id], enabled: !!id,
    queryFn: async () => {
      const [revs, reviews] = await Promise.all([
        q(supabase.from('weekly_update_revisions').select('*').eq('weekly_update_id', id!).order('revision_no')) as Promise<WeeklyRevision[]>,
        q(supabase.from('mentor_reviews').select('*').eq('weekly_update_id', id!).order('created_at')) as Promise<MentorReview[]>,
      ]);
      return { revs, reviews };
    },
  });
  const reviews = history.data?.reviews ?? [];
  const lastReview = reviews.at(-1);
  const dirty = useMemo(() => FIELDS.some((f) => text[f.k] !== (current?.[f.k] ?? '')), [text, current]);

  const refresh = () => Promise.all(['weekly', 'week-files', 'week-history', 'reviews', 'files'].map((k) => qc.invalidateQueries({ queryKey: [k] })));

  /** Insert-or-update the row. Returns the saved row. */
  const persist = async (status: 'draft' | 'pending_review' | 'needs_revision') => {
    if (!internship || !profile) throw new Error('Register your internship first.');
    if (current) {
      const { data, error } = await supabase.from('weekly_updates').update({ ...text, status }).eq('id', current.id).select().single();
      if (error) throw error; return data as WeeklyUpdate;
    }
    const { data, error } = await supabase.from('weekly_updates').insert({ internship_id: internship.id, student_id: profile.id, month_no: slot.month, week_no: slot.week, ...text, status }).select().single();
    if (error) throw error; return data as WeeklyUpdate;
  };

  const saveDraft = async () => {
    setBusy('draft');
    try {
      const keep = current?.status === 'needs_revision' ? 'needs_revision' : 'draft';
      const r = await persist(keep); setCurrent(r); await refresh();
      toast.success(keep === 'draft' ? 'Draft saved' : 'Changes saved — remember to resubmit');
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  };

  const submit = async () => {
    const v: Partial<Record<FieldKey, string>> = {};
    if (text.work_completed.trim().length < 10) v.work_completed = 'Please describe the work you completed (at least a sentence).';
    setErrs(v); if (Object.keys(v).length) return;
    const resub = current?.status === 'needs_revision';
    if (!(await confirm({ title: resub ? 'Resubmit this update?' : 'Submit for review?', message: `Month ${slot.month}, Week ${slot.week} will be sent to your mentor. You won’t be able to edit it unless they ask for a revision.`, confirmLabel: resub ? 'Resubmit' : 'Submit' }))) return;
    setBusy('submit');
    try {
      const r = await persist('pending_review'); setCurrent(r); await refresh();
      toast.success(resub ? 'Revised update sent to your mentor' : 'Weekly update submitted'); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  };

  const downloadPdf = async () => {
    if (!current || !profile) return;
    setBusy('pdf');
    try {
      const { buildWeeklyReportPdf } = await import('@/lib/pdf');
      const blob = await buildWeeklyReportPdf({ studentName: profile.full_name, roll: profile.roll_number, company: internship?.company_name, mentorName: mentor?.mentor?.full_name,
        update: current, revisions: history.data?.revs ?? [], reviews, mentorNames: mentor?.mentor ? { [mentor.mentor.id]: mentor.mentor.full_name } : {}, files: files.data ?? [] });
      downloadBlob(blob, `Weekly-report-M${slot.month}W${slot.week}.pdf`);
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  };

  const ensureParent = async () => {
    if (current) return { weekly_update_id: current.id };
    const r = await persist('draft'); setCurrent(r); await qc.invalidateQueries({ queryKey: ['weekly'] });
    return { weekly_update_id: r.id };
  };
  const supporting = (files.data ?? []).filter((f) => f.kind === 'supporting');
  const certs = (files.data ?? []).filter((f) => f.kind === 'certificate');
  const status = current?.status;

  return (
    <Modal size="xl" title={`Month ${slot.month} · Week ${slot.week}${slot.week > 4 ? ' (optional)' : ''}`} dismissable
      subtitle={<span className="row-wrap" style={{ gap: 8 }}>{status ? <Badge tone={WEEKLY_TONE[status]}>{WEEKLY_LABEL[status]}</Badge> : <Badge tone="b-mute">Not started</Badge>}<span className="xs muted">Add your report and any certificates for this week</span></span>}
      onClose={() => { if (dirty && editable && !window.confirm('You have unsaved changes. Close without saving?')) return; onClose(); }}
      footer={editable ? (
        <>
          {current && <Button variant="ghost" icon={<Download />} loading={busy === 'pdf'} onClick={downloadPdf}>PDF</Button>}
          <Button variant="soft" icon={<Save />} loading={busy === 'draft'} disabled={!dirty && !!current} onClick={saveDraft}>Save {status === 'needs_revision' ? 'changes' : 'draft'}</Button>
          <Button icon={<Send />} loading={busy === 'submit'} onClick={submit}>{status === 'needs_revision' ? 'Resubmit' : 'Submit for review'}</Button>
        </>
      ) : <Button variant="ghost" icon={<Download />} loading={busy === 'pdf'} onClick={downloadPdf}>Download as PDF</Button>}>
      <div className="editor">
        {status === 'needs_revision' && (
          <Alert kind="warn"><b>Your mentor asked for a revision.</b>{lastReview?.feedback ? <div className="pre" style={{ marginTop: 6 }}>“{lastReview.feedback}”</div> : <div style={{ marginTop: 4 }}>No written feedback was left — review your update and resubmit.</div>}</Alert>
        )}
        {status === 'pending_review' && <Alert kind="info">This update is with your mentor for review. You’ll be notified as soon as they respond.</Alert>}
        {status === 'reviewed' && <Alert kind="ok"><b>Reviewed by your mentor.</b>{lastReview?.feedback && <div className="pre" style={{ marginTop: 6 }}>“{lastReview.feedback}”</div>}</Alert>}

        <div className="card soft stack-sm">
          <div className="row" style={{ gap: 10 }}><span className="notif-ico"><Award size={18} /></span><div><b>Certificates</b><div className="xs muted">Upload a certificate for this week — PDF, JPG or PNG. It’s saved with this week automatically.</div></div></div>
          <FileUploader ownerId={profile!.id} bucket="student-certificates" kind="certificate" ensureParent={ensureParent} files={certs} readOnly={!editable}
            onChanged={refresh} title="Drop a certificate here or click to browse" />
        </div>

        <div className="editor-fields">
          {FIELDS.map((f) => (
            <div key={f.k} className={f.k === 'work_completed' || f.k === 'tasks_performed' ? 'span-2' : undefined}>
              <AreaField label={`${f.label}${'required' in f && f.required ? ' *' : ''}`} hint={f.hint} rows={f.rows} value={text[f.k]} disabled={!editable} error={errs[f.k]}
                onChange={(e) => { setText((t) => ({ ...t, [f.k]: e.target.value })); setErrs((x) => ({ ...x, [f.k]: undefined })); }} maxLength={8000} />
            </div>
          ))}
        </div>

        <div className="stack-sm"><span className="label">Supporting documents</span>
          <FileUploader ownerId={profile!.id} bucket="weekly-submissions" kind="supporting" ensureParent={ensureParent} files={supporting} readOnly={!editable}
            onChanged={refresh} title="Drop reports, screenshots or documents" /></div>

        {(history.data?.revs.length ?? 0) > 0 && (
          <div className="stack-sm">
            <span className="label row" style={{ gap: 6 }}><FileClock size={16} /> Submission & feedback history</span>
            <div className="timeline">
              {[...(history.data?.revs ?? []).map((r) => ({ t: r.submitted_at, kind: 'sub' as const, r })), ...reviews.map((r) => ({ t: r.created_at, kind: 'rev' as const, r }))]
                .sort((a, b) => +new Date(a.t) - +new Date(b.t)).map((e) => e.kind === 'sub' ? (
                  <div className="tl-item" key={'s' + e.r.id}><span className="tl-dot info"><Send size={15} /></span><div className="tl-body"><b>Submission {(e.r as WeeklyRevision).revision_no}</b><div className="when">{fmtDateTime(e.t)}</div>
                    <div className="muted small pre" style={{ marginTop: 4 }}>{(e.r as WeeklyRevision).work_completed.slice(0, 220)}{(e.r as WeeklyRevision).work_completed.length > 220 ? '…' : ''}</div></div></div>
                ) : (
                  <div className="tl-item" key={'r' + e.r.id}><span className={`tl-dot ${(e.r as MentorReview).status === 'reviewed' ? 'ok' : 'warn'}`}><FileClock size={15} /></span><div className="tl-body"><b>Mentor: {REVIEW_LABEL[(e.r as MentorReview).status]}</b> <Badge tone={REVIEW_TONE[(e.r as MentorReview).status]} plain>{fmtDate(e.t)}</Badge>
                    {(e.r as MentorReview).feedback && <div className="quote warn small pre" style={{ marginTop: 6 }}>{(e.r as MentorReview).feedback}</div>}</div></div>
                ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
