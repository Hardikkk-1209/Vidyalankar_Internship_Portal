import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { fetchAll, q, supabase } from '@/lib/supabase';
import { loadPortfolio } from '@/lib/portfolio';
import { durationLabel, fmtDate, fmtDateTime, INTERNSHIP_LABEL, INTERNSHIP_TONE, REVIEW_LABEL, REVIEW_TONE, WEEKLY_LABEL, WEEKLY_TONE } from '@/lib/utils';
import type { StudentRow, UploadedFile } from '@/lib/types';
import { Avatar, Badge, KV, ProgressBar, SkeletonList, Tabs } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { FileList } from '@/components/ui/FileUI';
import { StudentDocsActions } from '../shared/StudentDocsActions';
import { AchievementReviewCard } from './AchievementReview';

export default function StudentDetail() {
  const { id } = useParams(); const nav = useNavigate();
  const [tab, setTab] = useState<'overview' | 'weekly' | 'certs' | 'history'>('overview');
  const row = useQuery({ queryKey: ['student-row', id], queryFn: () => q(supabase.from('student_directory').select('*').eq('student_id', id!).maybeSingle()) as Promise<StudentRow | null> });
  const data = useQuery({ queryKey: ['student-portfolio', id], queryFn: () => loadPortfolio(id!), enabled: !!row.data });
  const achFiles = useQuery({ queryKey: ['student-ach-files', id], enabled: !!row.data, queryFn: () => fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').eq('owner_id', id!).order('created_at').range(a, b)) });
  const s = row.data; const d = data.data;
  const achByA = useMemo(() => { const m = new Map<string, UploadedFile[]>(); (achFiles.data ?? []).forEach((f) => f.achievement_id && m.set(f.achievement_id, [...(m.get(f.achievement_id) ?? []), f])); return m; }, [achFiles.data]);

  if (row.isLoading) return <div className="page"><SkeletonList n={4} /></div>;
  if (!s) return <div className="page"><div className="card"><EmptyState kind="people" title="Student not found" text="This student isn’t assigned to you." action={<Link to="/mentor/students" className="btn btn-soft btn-sm">Back to my students</Link>} /></div></div>;

  const intFiles = (d?.files ?? []).filter((f) => f.kind === 'internship_doc');
  const offerFiles = (d?.files ?? []).filter((f) => f.kind === 'offer_letter');
  return (
    <div className="page">
      <div><Link to="/mentor/students" className="link-btn small row" style={{ gap: 4, marginBottom: 10 }}><ArrowLeft size={14} /> My students</Link>
        <div className="spread" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div className="row"><Avatar name={s.full_name} id={s.student_id} size="lg" /><div><h2>{s.full_name}</h2><p className="muted">{[s.roll_number && `Roll ${s.roll_number}`, s.branch, s.email].filter(Boolean).join(' · ')}</p>
            <div className="row-wrap" style={{ marginTop: 8, gap: 6 }}>{s.internship_status && <Badge tone={INTERNSHIP_TONE[s.internship_status]}>{INTERNSHIP_LABEL[s.internship_status]}</Badge>}{s.pending_reviews > 0 && <Badge tone="b-info">{s.pending_reviews} to review</Badge>}</div></div></div>
          <StudentDocsActions studentId={s.student_id} name={s.full_name} />
        </div>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview' }, { value: 'weekly', label: 'Weekly updates', count: s.pending_reviews }, { value: 'certs', label: 'Certificates & achievements' }, { value: 'history', label: 'Review history' }]} />

      {data.isLoading ? <SkeletonList n={3} /> : !d ? null : tab === 'overview' ? (
        <div className="grid cols-2">
          <div className="card"><div className="card-head"><h3>Personal information</h3></div><KV items={[['Name', s.full_name], ['Email', s.email], ['Roll number', s.roll_number], ['Branch', s.branch], ['Phone', d.profile.phone]]} /></div>
          <div className="card"><div className="card-head"><h3>Internship</h3></div>{d.internship ? <KV items={[['Company', d.internship.company_name], ['Domain', d.internship.domain], ['Start date', fmtDate(d.internship.start_date)], ['End date', fmtDate(d.internship.end_date)], ['Duration', durationLabel(d.internship.start_date, d.internship.end_date)], ['Status', s.internship_status ? INTERNSHIP_LABEL[s.internship_status] : '—']]} /> : <p className="muted">Internship not registered yet.</p>}</div>
          <div className="card"><div className="card-head"><h3>Submission progress</h3></div>
            <div className="spread small"><span className="muted">Weekly updates submitted</span><b className="mono">{s.weeks_submitted}/{s.weeks_total ?? 0}</b></div><ProgressBar value={s.weeks_total ? (s.weeks_submitted / s.weeks_total) * 100 : 0} tone="accent" />
            <div className="grid cols-3" style={{ marginTop: 16, gap: 10 }}><div className="card soft tight center"><b style={{ fontSize: 22 }}>{s.weeks_reviewed}</b><div className="xs muted">Reviewed</div></div><div className="card soft tight center"><b style={{ fontSize: 22 }}>{s.pending_reviews}</b><div className="xs muted">Pending</div></div><div className="card soft tight center"><b style={{ fontSize: 22 }}>{s.needs_revision}</b><div className="xs muted">Revision</div></div></div></div>
          <div className="card"><div className="card-head"><h3>Offer letter</h3></div><FileList files={offerFiles} empty="The student hasn’t uploaded an offer letter yet." /></div>
          <div className="card"><div className="card-head"><h3>Other internship documents</h3></div><FileList files={intFiles} empty="No other documents uploaded." /></div>
        </div>
      ) : tab === 'weekly' ? (
        d.weekly.length === 0 ? <div className="card"><EmptyState kind="calendar" title="No submissions yet" text="Weekly updates appear here once the student submits them." /></div> : (
          <div className="table-wrap"><table className="tbl"><thead><tr><th>Week</th><th>Status</th><th>Submitted</th><th>Work completed</th><th /></tr></thead><tbody>
            {d.weekly.map((w) => <tr key={w.id} className="click" onClick={() => nav(`/mentor/review/${w.id}`)}><td className="strong" style={{ whiteSpace: 'nowrap' }}>M{w.month_no} · W{w.week_no}</td>
              <td><div className="row-wrap" style={{ gap: 6 }}><Badge tone={WEEKLY_TONE[w.status]}>{WEEKLY_LABEL[w.status]}</Badge>{w.revision_no > 1 && <Badge tone="b-warn" plain>×{w.revision_no}</Badge>}</div></td>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(w.submitted_at)}</td><td className="muted" style={{ maxWidth: 380 }}><span className="truncate" style={{ display: 'block' }}>{w.work_completed}</span></td><td><span className="link-btn small">Open</span></td></tr>)}
          </tbody></table></div>
        )
      ) : tab === 'certs' ? (
        d.achievements.length === 0 ? <div className="card"><EmptyState kind="files" title="No certificates or achievements yet" /></div> : <div className="gallery">{d.achievements.map((a) => <AchievementReviewCard key={a.id} a={a} files={achByA.get(a.id) ?? []} />)}</div>
      ) : (
        d.reviews.length === 0 ? <div className="card"><EmptyState kind="reviews" title="No reviews yet" text="Decisions and feedback you give this student are kept here permanently." /></div> : (
          <div className="card"><div className="timeline">{[...d.reviews].reverse().map((r) => { const w = d.weekly.find((x) => x.id === r.weekly_update_id); const a = d.achievements.find((x) => x.id === r.achievement_id); return (
            <div className="tl-item" key={r.id}><span className={`tl-dot ${r.status === 'reviewed' || r.status === 'verified' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'}`}>•</span><div className="tl-body">
              <div className="row-wrap" style={{ gap: 8 }}><b>{w ? `Month ${w.month_no}, Week ${w.week_no}` : a?.title}</b><Badge tone={REVIEW_TONE[r.status]}>{REVIEW_LABEL[r.status]}</Badge></div>
              <div className="when">{d.mentorNames[r.mentor_id] ?? 'Mentor'} · {fmtDateTime(r.created_at)}</div>{r.feedback && <div className="quote small pre" style={{ marginTop: 6 }}>{r.feedback}</div>}</div></div>); })}</div></div>
        )
      )}
    </div>
  );
}
