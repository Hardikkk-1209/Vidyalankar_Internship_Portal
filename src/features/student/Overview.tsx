import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Award, Briefcase, CalendarCheck2, ClipboardList, FileCheck2, MessageSquareText, Send, Trophy } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Badge, ProgressBar, SkeletonCards, StatCard } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { ago, buildSlots, fmtDate, greeting, INTERNSHIP_LABEL, INTERNSHIP_TONE, internshipPhase, slotKey, toDate, categoryLabel, REVIEW_LABEL } from '@/lib/utils';
import { useAchievements, useInternship, useMentor, useMyFiles, useMyReviews, useWeekly } from './data';

export default function Overview() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const internship = useInternship(); const mentor = useMentor(); const weekly = useWeekly();
  const ach = useAchievements(); const files = useMyFiles(); const reviews = useMyReviews();

  // generate any "due soon" reminders for this student (server de-duplicates them)
  useEffect(() => { supabase.rpc('refresh_my_deadline_reminders').then(() => qc.invalidateQueries({ queryKey: ['notifications'] })); }, [qc]);

  const loading = internship.isLoading || weekly.isLoading;
  const i = internship.data;
  const slots = useMemo(() => buildSlots(i?.months_added ?? 0), [i]);
  const byKey = useMemo(() => new Map((weekly.data ?? []).map((w) => [slotKey(w.month_no, w.week_no), w])), [weekly.data]);
  const submitted = (weekly.data ?? []).filter((w) => w.status !== 'draft' && w.week_no <= 4).length;
  const pending = (weekly.data ?? []).filter((w) => w.status === 'pending_review').length;
  const revision = (weekly.data ?? []).filter((w) => w.status === 'needs_revision').length;
  const certs = (files.data ?? []).filter((f) => f.kind === 'certificate' || f.kind === 'achievement').length;
  const phase = i ? internshipPhase(i.start_date, i.end_date) : null;

  const upcoming = slots.filter((s) => { const w = byKey.get(slotKey(s.month, s.week)); return !w || w.status === 'draft' || w.status === 'needs_revision'; }).slice(0, 4);

  const activity = useMemo(() => {
    const out: { when: string; icon: JSX.Element; tone: string; title: string; sub: string; to: string }[] = [];
    (weekly.data ?? []).filter((w) => w.submitted_at).forEach((w) => out.push({ when: w.submitted_at!, icon: <Send size={16} />, tone: 'info', title: `Submitted Month ${w.month_no}, Week ${w.week_no}`, sub: w.revision_no > 1 ? `Resubmission #${w.revision_no}` : 'Weekly update', to: `/student/weekly?week=${w.id}` }));
    (ach.data ?? []).forEach((a) => out.push({ when: a.created_at, icon: <Award size={16} />, tone: '', title: `Added “${a.title}”`, sub: categoryLabel(a.category), to: '/student/achievements' }));
    (reviews.data ?? []).forEach((r) => out.push({ when: r.created_at, icon: <MessageSquareText size={16} />, tone: r.status === 'needs_revision' || r.status === 'clarification' ? 'warn' : r.status === 'rejected' ? 'bad' : 'ok', title: `${r.mentor?.full_name ?? 'Your mentor'}: ${REVIEW_LABEL[r.status]}`, sub: r.feedback ?? 'No written feedback', to: '/student/feedback' }));
    return out.sort((a, b) => +toDate(b.when) - +toDate(a.when)).slice(0, 6);
  }, [weekly.data, ach.data, reviews.data]);

  if (loading) return <div className="page narrow"><SkeletonCards n={4} h={110} /><SkeletonCards n={2} h={220} /></div>;
  const first = profile?.full_name?.split(' ')[0] ?? 'there';
  const lead = !i ? 'Set up your internship details to start submitting weekly updates and collecting certificates.'
    : revision > 0 ? `${revision} weekly update${revision === 1 ? ' needs' : 's need'} a revision — your mentor left feedback.`
    : slots.length === 0 ? 'Add your first month on the Weekly updates page to get started.'
    : upcoming.length ? `Next up: Month ${upcoming[0].month}, Week ${upcoming[0].week}.` : 'Everything in your added months is submitted.';

  return (
    <div className="page narrow">
      <header className="page-head">
        <div><h2>{greeting()}, {first}</h2><p>{lead}</p></div>
        {i ? <Button icon={<Send />} onClick={() => nav('/student/weekly')}>Weekly updates</Button> : <Button icon={<Briefcase />} onClick={() => nav('/student/internship')}>Register internship</Button>}
      </header>

      {!i ? (
        <div className="card"><EmptyState kind="calendar" title="No internship registered yet" text="Add your company, domain, department and faculty mentor. Your mentor will then see everything you submit." action={<Link className="btn btn-primary btn-sm" to="/student/internship">Register internship</Link>} /></div>
      ) : (
        <>
          <section className="grid cols-4 stagger">
            <StatCard tint="lav" icon={<CalendarCheck2 size={18} />} label="Weekly updates" value={submitted} sub={slots.length ? `of ${slots.length} weeks` : 'add a month to begin'} />
            <StatCard tint="rose" icon={<ClipboardList size={18} />} label="With your mentor" value={pending} sub={revision ? `${revision} need revision` : 'awaiting review'} />
            <StatCard tint="mint" icon={<FileCheck2 size={18} />} label="Certificates" value={certs} sub="uploaded files" />
            <StatCard tint="peach" icon={<Trophy size={18} />} label="Achievements" value={ach.data?.length ?? 0} sub={`${(ach.data ?? []).filter((a) => a.verification_status === 'verified').length} verified`} />
          </section>

          <section className="card">
            <div className="spread" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
              <div><h3>{i.company_name}</h3><p className="muted small">{i.domain} · {fmtDate(i.start_date)} → {fmtDate(i.end_date)} · Mentor: {mentor.data?.mentor?.full_name ?? i.mentor_name ?? '—'}</p></div>
              <Badge tone={phase ? INTERNSHIP_TONE[phase] : undefined}>{phase ? INTERNSHIP_LABEL[phase] : ''}</Badge>
            </div>
            <div className="spread xs muted" style={{ marginBottom: 6 }}><span>Weekly updates submitted</span><b className="mono">{submitted} / {slots.length}</b></div>
            <ProgressBar value={slots.length ? (submitted / slots.length) * 100 : 0} tone="accent" />
          </section>
        </>
      )}

      <section className="grid cols-2">
        <div className="card">
          <div className="card-head"><h3>Up next</h3><Link to="/student/weekly" className="link-btn small">All weeks <ArrowRight size={14} /></Link></div>
          {!i ? <p className="muted small">Register your internship to get started.</p> : slots.length === 0 ? (
            <div className="stack-sm"><p className="muted small">You haven’t added a month yet.</p><div><Link to="/student/weekly" className="btn btn-soft btn-sm">Add Month 1</Link></div></div>
          ) : upcoming.length === 0 ? <p className="muted small">All added weeks are submitted.</p> : upcoming.map((s) => {
            const w = byKey.get(slotKey(s.month, s.week));
            return (
              <Link key={s.idx} to={w ? `/student/weekly?week=${w.id}` : `/student/weekly?slot=${s.month}-${s.week}`} className="list-row">
                <span className="notif-ico"><CalendarCheck2 size={17} /></span>
                <div className="grow"><b className="small">Month {s.month} · Week {s.week}</b><div className="xs muted">{w?.status === 'needs_revision' ? 'Mentor asked for changes' : w ? 'Draft saved' : 'Not started'}</div></div>
                <Badge tone={w?.status === 'needs_revision' ? 'b-warn' : 'b-mute'}>{w?.status === 'needs_revision' ? 'Revise' : w ? 'Draft' : 'To do'}</Badge>
              </Link>
            );
          })}
        </div>
        <div className="card">
          <div className="card-head"><h3>Recent activity</h3></div>
          {activity.length === 0 ? <EmptyState kind="inbox" title="Nothing yet" text="Your submissions, certificates and mentor reviews will appear here." /> : (
            <div className="timeline">
              {activity.slice(0, 5).map((a, k) => (
                <Link key={k} to={a.to} className="tl-item">
                  <span className={`tl-dot ${a.tone}`}>{a.icon}</span>
                  <div className="tl-body"><b>{a.title}</b><div className="muted small truncate" style={{ maxWidth: 300 }}>{a.sub}</div><div className="when">{ago(a.when)}</div></div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
