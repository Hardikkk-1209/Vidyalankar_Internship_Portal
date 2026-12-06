import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Download, RotateCcw } from 'lucide-react';
import { fetchAll, friendlyError, q, supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { downloadBlob } from '@/lib/csv';
import { fmtDate, fmtDateTime, REVIEW_LABEL, REVIEW_TONE, WEEKLY_LABEL, WEEKLY_TONE } from '@/lib/utils';
import type { Internship, MentorReview, UploadedFile, WeeklyRevision, WeeklyUpdate } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/Confirm';
import { Alert, Avatar, AreaField, Badge, SkeletonList } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { FileList } from '@/components/ui/FileUI';
import { useSubmissions } from './data';

type Item = WeeklyUpdate & { student: { id: string; full_name: string; email: string; roll_number: string | null; branch: string | null } | null };
type Rev = MentorReview & { mentor: { full_name: string } | null };

export default function ReviewPage() {
  const { id } = useParams(); const nav = useNavigate(); const toast = useToast(); const confirm = useConfirm(); const qc = useQueryClient();
  const [feedback, setFeedback] = useState(''); const [busy, setBusy] = useState<string | null>(null);
  const pendingList = useSubmissions('pending_review');

  const item = useQuery({ queryKey: ['review-item', id], queryFn: () => q(supabase.from('weekly_updates').select('*, student:profiles!weekly_student_fk(id, full_name, email, roll_number, branch)').eq('id', id!).maybeSingle()) as Promise<Item | null> });
  const sid = item.data?.student_id;
  const extra = useQuery({
    queryKey: ['review-extra', id], enabled: !!sid,
    queryFn: async () => {
      const [internship, files, revs, reviews] = await Promise.all([
        q(supabase.from('student_internships').select('*').eq('student_id', sid!).maybeSingle()) as Promise<Internship | null>,
        fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').eq('weekly_update_id', id!).order('created_at').range(a, b)),
        q(supabase.from('weekly_update_revisions').select('*').eq('weekly_update_id', id!).order('revision_no')) as Promise<WeeklyRevision[]>,
        q(supabase.from('mentor_reviews').select('*, mentor:profiles!mentor_reviews_mentor_id_fkey(full_name)').eq('weekly_update_id', id!).order('created_at')) as Promise<Rev[]>,
      ]);
      return { internship, files, revs, reviews };
    },
  });

  if (item.isLoading) return <div className="page"><SkeletonList n={4} /></div>;
  const u = item.data;
  if (!u) return <div className="page"><div className="card"><EmptyState kind="search" title="Submission not found" text="It may have been removed, or it isn’t one of your students’ submissions." action={<Link to="/mentor/pending" className="btn btn-soft btn-sm">Back to pending reviews</Link>} /></div></div>;

  const e = extra.data; const canReview = u.status === 'pending_review';
  const names: Record<string, string> = {}; (e?.reviews ?? []).forEach((r) => { if (r.mentor) names[r.mentor_id] = r.mentor.full_name; });
  const supporting = (e?.files ?? []).filter((f) => f.kind === 'supporting'); const certs = (e?.files ?? []).filter((f) => f.kind === 'certificate');

  const decide = async (status: 'reviewed' | 'needs_revision') => {
    if (!(await confirm({ title: status === 'reviewed' ? 'Mark as reviewed?' : 'Request a revision?', message: status === 'reviewed' ? `${u.student?.full_name} will be notified that Month ${u.month_no}, Week ${u.week_no} is reviewed.` : `${u.student?.full_name} will be asked to edit and resubmit Month ${u.month_no}, Week ${u.week_no}.`, confirmLabel: status === 'reviewed' ? 'Mark reviewed' : 'Request revision' }))) return;
    setBusy(status);
    try {
      const { error } = await supabase.rpc('review_weekly_update', { p_update: u.id, p_status: status, p_feedback: feedback.trim() || null });
      if (error) throw error;
      toast.success(status === 'reviewed' ? 'Marked as reviewed' : 'Revision requested');
      await Promise.all(['review-item', 'review-extra', 'mentor-submissions', 'mentor-students', 'nav-badges', 'notifications'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      const next = (pendingList.data ?? []).find((s) => s.id !== u.id);
      setFeedback('');
      if (next) nav(`/mentor/review/${next.id}`, { replace: true });
    } catch (x) { toast.error(friendlyError(x)); } finally { setBusy(null); }
  };

  const pdf = async () => {
    setBusy('pdf');
    try {
      const { buildWeeklyReportPdf } = await import('@/lib/pdf');
      downloadBlob(await buildWeeklyReportPdf({ studentName: u.student?.full_name ?? 'Student', roll: u.student?.roll_number, company: e?.internship?.company_name, update: u, revisions: e?.revs ?? [], reviews: e?.reviews ?? [], mentorNames: names, files: e?.files ?? [] }), `${(u.student?.full_name ?? 'student').replace(/\W+/g, '_')}-M${u.month_no}W${u.week_no}.pdf`);
    } catch (x) { toast.error(friendlyError(x)); } finally { setBusy(null); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><Link to="/mentor/pending" className="link-btn small row" style={{ gap: 4, marginBottom: 6 }}><ArrowLeft size={14} /> Back to reviews</Link>
          <h2>Month {u.month_no} · Week {u.week_no}</h2>
          <p className="row-wrap" style={{ gap: 8 }}><Badge tone={WEEKLY_TONE[u.status]}>{WEEKLY_LABEL[u.status]}</Badge>{u.revision_no > 1 && <Badge tone="b-warn" plain>Submission {u.revision_no}</Badge>}<span className="small">Submitted {fmtDateTime(u.submitted_at)}</span></p></div>
        <Button variant="ghost" icon={<Download />} loading={busy === 'pdf'} onClick={pdf}>Download report PDF</Button>
      </div>

      <div className="page-grid split">
        <div className="stack">
          {[['Work completed', u.work_completed], ['Tasks performed', u.tasks_performed], ['Skills learned', u.skills_learned], ['Challenges faced', u.challenges]].map(([label, text]) => (
            <div className="card" key={label}><h4 style={{ marginBottom: 10 }}>{label}</h4>{text ? <p className="pre">{text}</p> : <p className="muted small">Nothing entered.</p>}</div>
          ))}
          <div className="card"><h4 style={{ marginBottom: 12 }}>Supporting documents</h4><FileList files={supporting} empty="No supporting documents attached." /></div>
          <div className="card"><h4 style={{ marginBottom: 12 }}>Certificates</h4><FileList files={certs} empty="No certificates attached." /></div>
          {(e?.revs.length ?? 0) > 1 && (
            <div className="card"><h4 style={{ marginBottom: 12 }}>Earlier submissions</h4><div className="stack-sm">{e!.revs.slice(0, -1).map((r) => (
              <details key={r.id} className="card soft tight"><summary style={{ cursor: 'pointer', fontWeight: 700 }}>Submission {r.revision_no} · {fmtDateTime(r.submitted_at)}</summary><div className="stack-sm" style={{ marginTop: 10 }}>
                {[['Work completed', r.work_completed], ['Tasks', r.tasks_performed], ['Skills', r.skills_learned], ['Challenges', r.challenges]].map(([l, t]) => t ? <div key={l}><div className="label small">{l}</div><p className="pre small">{t}</p></div> : null)}</div></details>
            ))}</div></div>
          )}
        </div>

        <aside className="rail">
          <div className="card">
            <div className="row"><Avatar name={u.student?.full_name} id={u.student_id} size="md" /><div className="grow"><b>{u.student?.full_name}</b><div className="xs muted">{[u.student?.roll_number && `Roll ${u.student.roll_number}`, u.student?.branch].filter(Boolean).join(' · ')}</div></div></div>
            {e?.internship && <p className="small muted" style={{ marginTop: 12 }}><b style={{ color: 'var(--ink)' }}>{e.internship.company_name}</b> · {e.internship.domain}<br />{fmtDate(e.internship.start_date)} – {fmtDate(e.internship.end_date)}</p>}
            <Link to={`/mentor/students/${u.student_id}`} className="btn btn-soft btn-sm btn-block" style={{ marginTop: 12 }}>Open student profile</Link>
          </div>

          <div className="card">
            <h4 style={{ marginBottom: 12 }}>Your review</h4>
            {canReview ? (
              <div className="stack">
                <AreaField label="Feedback (optional)" rows={5} value={feedback} onChange={(ev) => setFeedback(ev.target.value)} placeholder="Share what went well and what to improve…" maxLength={4000} />
                <div className="review-quick">
                  <Button variant="ok" icon={<CheckCircle2 />} loading={busy === 'reviewed'} disabled={!!busy} onClick={() => decide('reviewed')}>Mark as reviewed</Button>
                  <Button variant="warn" icon={<RotateCcw />} loading={busy === 'needs_revision'} disabled={!!busy} onClick={() => decide('needs_revision')}>Request revision</Button>
                </div>
              </div>
            ) : <Alert kind={u.status === 'reviewed' ? 'ok' : 'info'}>{u.status === 'reviewed' ? 'You’ve reviewed this submission.' : u.status === 'needs_revision' ? 'Waiting for the student to revise and resubmit.' : 'This is still a draft.'}</Alert>}
          </div>

          <div className="card">
            <h4 style={{ marginBottom: 12 }}>Review history</h4>
            {!e?.reviews.length ? <p className="muted small">No reviews yet.</p> : <div className="timeline">{e.reviews.map((r) => (
              <div className="tl-item" key={r.id}><span className={`tl-dot ${r.status === 'reviewed' ? 'ok' : 'warn'}`}><CheckCircle2 size={15} /></span><div className="tl-body">
                <Badge tone={REVIEW_TONE[r.status]}>{REVIEW_LABEL[r.status]}</Badge><div className="when" style={{ marginTop: 4 }}>{r.mentor?.full_name} · {fmtDateTime(r.created_at)}{r.revision_no ? ` · submission ${r.revision_no}` : ''}</div>
                {r.feedback && <div className="quote small pre" style={{ marginTop: 6 }}>{r.feedback}</div>}</div></div>
            ))}</div>}
          </div>
        </aside>
      </div>
    </div>
  );
}
