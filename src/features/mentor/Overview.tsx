import { Link } from 'react-router-dom';
import { Award, CheckCircle2, ClipboardList, RotateCcw, Users, Activity } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Avatar, Badge, ProgressBar, SkeletonCards, StatCard } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { ago, greeting } from '@/lib/utils';
import { useMyStudents, useStudentAchievements, useSubmissions } from './data';

export default function MentorOverview() {
  const { profile } = useAuth();
  const students = useMyStudents(); const subs = useSubmissions('all'); const achs = useStudentAchievements();
  const rows = students.data ?? []; const all = subs.data ?? [];
  const active = rows.filter((s) => s.internship_status === 'active').length;
  const pending = rows.reduce((n, s) => n + s.pending_reviews, 0);
  const reviewed = all.filter((s) => s.status === 'reviewed').length;
  const revision = rows.reduce((n, s) => n + s.needs_revision, 0);
  const pendingCerts = (achs.data ?? []).filter((x) => x.verification_status === 'pending');

  if (students.isLoading || subs.isLoading || achs.isLoading) return <div className="page"><SkeletonCards n={6} /></div>;
  const recent = all.filter((s) => s.status === 'pending_review').slice(0, 5);
  const recentReviewed = all.filter((s) => s.status === 'reviewed' || s.status === 'needs_revision').sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at)).slice(0, 5);

  return (
    <div className="page">
      <div className="page-head"><div><h2>{greeting()}, {profile?.full_name.split(' ')[0]}</h2><p>{pending ? `${pending} submission${pending === 1 ? '' : 's'} waiting for your review.` : 'You’re all caught up on reviews.'}</p></div></div>
      <div className="page-grid">
        <div className="stack-lg">
          <section className="grid cols-3">
            <StatCard tint="lav" icon={<Users size={18} />} label="Assigned students" value={rows.length} />
            <StatCard tint="mint" icon={<Activity size={18} />} label="Active internships" value={active} />
            <StatCard tint="peach" icon={<ClipboardList size={18} />} label="Pending reviews" value={pending} sub="need your attention" />
            <StatCard tint="sky" icon={<CheckCircle2 size={18} />} label="Reviewed submissions" value={reviewed} />
            <StatCard tint="butter" icon={<RotateCcw size={18} />} label="Needing revision" value={revision} sub="with students" />
            <StatCard tint="rose" icon={<Award size={18} />} label="Certificates to verify" value={pendingCerts.length} sub="awaiting your decision" />
          </section>

          <section className="grid cols-2">
            <div className="card">
              <div className="card-head"><h3>Recent submissions</h3><Link to="/mentor/pending" className="link-btn small">View all</Link></div>
              {recent.length === 0 ? <EmptyState kind="inbox" title="Nothing waiting" text="New student submissions will appear here." /> : recent.map((s) => (
                <Link key={s.id} to={`/mentor/review/${s.id}`} className="list-row">
                  <Avatar name={s.student?.full_name} id={s.student_id} /><div className="grow"><b className="small">{s.student?.full_name}</b><div className="xs muted">Month {s.month_no}, Week {s.week_no} · {s.submitted_at ? ago(s.submitted_at) : ''}</div></div>
                  {s.revision_no > 1 ? <Badge tone="b-warn">Revised</Badge> : <Badge tone="b-info">New</Badge>}
                </Link>
              ))}
            </div>
            <div className="card">
              <div className="card-head"><h3>Recently reviewed</h3><Link to="/mentor/reviewed" className="link-btn small">View all</Link></div>
              {recentReviewed.length === 0 ? <EmptyState kind="reviews" title="No reviews yet" text="Reports you review will be listed here." /> : recentReviewed.map((s) => (
                <Link key={s.id} to={`/mentor/review/${s.id}`} className="list-row">
                  <Avatar name={s.student?.full_name} id={s.student_id} /><div className="grow"><b className="small">{s.student?.full_name}</b><div className="xs muted">Month {s.month_no}, Week {s.week_no}</div></div>
                  <Badge tone={s.status === 'reviewed' ? 'b-ok' : 'b-warn'}>{s.status === 'reviewed' ? 'Reviewed' : 'Revision'}</Badge>
                </Link>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h3>Student progress</h3><Link to="/mentor/students" className="link-btn small">All students</Link></div>
            {rows.length === 0 ? <EmptyState kind="people" title="No students assigned yet" text="Students appear here once they select you as their mentor and your account is linked, or an administrator assigns them to you." /> : (
              <div className="stack-sm">{rows.slice(0, 8).map((s) => (
                <Link key={s.student_id} to={`/mentor/students/${s.student_id}`} className="list-row" style={{ gap: 14 }}>
                  <Avatar name={s.full_name} id={s.student_id} /><div style={{ width: 170 }} className="truncate"><b className="small">{s.full_name}</b><div className="xs muted truncate">{s.company_name ?? 'No internship yet'}</div></div>
                  <div className="grow" style={{ minWidth: 100 }}><ProgressBar value={s.weeks_total ? (s.weeks_submitted / s.weeks_total) * 100 : 0} tone="accent" /></div>
                  <span className="small mono muted" style={{ width: 54, textAlign: 'right' }}>{s.weeks_submitted}/{s.weeks_total ?? 0}</span>
                </Link>
              ))}</div>
            )}
          </section>
        </div>

      </div>
    </div>
  );
}
