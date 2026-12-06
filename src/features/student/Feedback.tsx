import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CalendarCheck2 } from 'lucide-react';
import { Avatar, Badge, Chips, SkeletonList } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { ago, fmtDateTime, REVIEW_LABEL, REVIEW_TONE } from '@/lib/utils';
import { useAchievements, useMyReviews, useWeekly } from './data';

export default function Feedback() {
  const reviews = useMyReviews(); const weekly = useWeekly(); const ach = useAchievements();
  const [tab, setTab] = useState<'all' | 'weekly' | 'achievement'>('all');
  const wk = useMemo(() => new Map((weekly.data ?? []).map((w) => [w.id, w])), [weekly.data]);
  const ac = useMemo(() => new Map((ach.data ?? []).map((a) => [a.id, a])), [ach.data]);
  const rows = (reviews.data ?? []).filter((r) => tab === 'all' || (tab === 'weekly' ? r.weekly_update_id : r.achievement_id));

  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <div className="page-head"><div><h2>Mentor feedback</h2><p>Every review, decision and comment from your mentor — newest first. Nothing is ever overwritten.</p></div></div>
      <Chips value={tab} onChange={setTab} options={[{ value: 'all', label: 'All' }, { value: 'weekly', label: 'Weekly reports' }, { value: 'achievement', label: 'Certificates' }]} />
      {reviews.isLoading ? <SkeletonList n={3} /> : rows.length === 0 ? (
        <div className="card"><EmptyState kind="reviews" title="No feedback yet" text="When your mentor reviews a weekly update or verifies a certificate, it will show up here." /></div>
      ) : (
        <div className="stack">
          {rows.map((r) => {
            const w = r.weekly_update_id ? wk.get(r.weekly_update_id) : undefined; const a = r.achievement_id ? ac.get(r.achievement_id) : undefined;
            return (
              <div key={r.id} className="card hover">
                <div className="spread" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <Avatar name={r.mentor?.full_name} id={r.mentor_id} />
                    <div><b>{r.mentor?.full_name ?? 'Your mentor'}</b><div className="xs muted" title={fmtDateTime(r.created_at)}>{ago(r.created_at)}</div></div>
                  </div>
                  <Badge tone={REVIEW_TONE[r.status]}>{REVIEW_LABEL[r.status]}</Badge>
                </div>
                <div className="row small muted" style={{ margin: '12px 0 8px', gap: 8 }}>
                  {w ? <><CalendarCheck2 size={15} /><Link className="link-btn" to={`/student/weekly?week=${w.id}`}>Month {w.month_no}, Week {w.week_no}</Link>{r.revision_no ? <span>· submission {r.revision_no}</span> : null}</>
                    : a ? <><Award size={15} /><Link className="link-btn" to={`/student/achievements?q=${encodeURIComponent(a.title)}`}>{a.title}</Link></> : null}
                </div>
                {r.feedback ? <div className="quote pre">{r.feedback}</div> : <p className="muted small">No written feedback was left with this decision.</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
