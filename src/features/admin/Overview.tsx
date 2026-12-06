import { Link } from 'react-router-dom';
import { Award, Building2, ClipboardCheck, GraduationCap, UserCheck } from 'lucide-react';
import { ago, greeting } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { Badge, Skeleton, SkeletonCards, StatCard } from '@/components/ui/primitives';
import { ErrorState, EmptyState } from '@/components/ui/EmptyState';
import { Donut, TrendChart } from '@/components/ui/Charts';
import { actionLabel, useAudit, useOverview } from './data';

export default function Overview() {
  const { profile } = useAuth(); const o = useOverview(); const audit = useAudit(8);
  const d = o.data;
  return (
    <div className="page">
      <header className="page-head">
        <div><h2>{greeting()}, {profile?.full_name?.split(' ')[0] || 'Admin'}</h2>
          <p>{d ? 'Mentors sign up and get their students automatically — nothing needs your approval.' : 'Loading the latest numbers…'}</p></div>
        <div className="row-wrap"><Link to="/admin/faculty" className="btn btn-soft btn-sm">Manage faculty</Link><Link to="/admin/reports" className="btn btn-primary btn-sm">Export a report</Link></div>
      </header>

      {o.isLoading ? <SkeletonCards n={4} /> : o.error ? <ErrorState error={o.error} onRetry={() => o.refetch()} /> : d && (
        <>
          <div className="grid auto stagger">
            <Link to="/admin/students"><StatCard tint="lav" icon={<GraduationCap />} label="Students" value={d.students} sub={`${d.active_internships} interning now`} /></Link>
            <Link to="/admin/faculty"><StatCard tint="mint" icon={<UserCheck />} label="Mentors signed up" value={d.mentors} sub="linked automatically" /></Link>
            <Link to="/admin/records"><StatCard tint="peach" icon={<Building2 />} label="Internships" value={d.active_internships + d.completed_internships + d.upcoming_internships} sub={`${d.completed_internships} completed · ${d.upcoming_internships} upcoming`} /></Link>
            <Link to="/admin/certificates"><StatCard tint="sky" icon={<Award />} label="Certificates" value={d.certificates} sub={`${d.achievements} achievements logged`} /></Link>
          </div>
          <div className="grid cols-2">
            <div className="card"><div className="card-head"><h3>Weekly submissions</h3><span className="xs muted">Last 8 weeks</span></div><TrendChart data={d.submissions_trend} name="Submissions" /></div>
            <div className="card"><div className="card-head"><h3>Internship status</h3></div>
              <Donut data={[{ label: 'In progress', value: d.active_internships }, { label: 'Completed', value: d.completed_internships }, { label: 'Upcoming', value: d.upcoming_internships }]} /></div>
          </div>
          <div className="grid cols-2">
            <div className="card"><div className="card-head"><h3>Needs attention</h3></div>
              <div className="stack-sm">
                <Link to="/admin/students" className="list-row"><span className="notif-ico"><UserCheck size={18} /></span><div className="grow"><b>Waiting for their mentor to sign up</b><div className="xs muted">Attached automatically once the mentor registers</div></div><Badge tone={d.pending_assignments ? 'b-warn' : 'b-mute'}>{d.pending_assignments}</Badge></Link>
                <div className="list-row"><span className="notif-ico"><ClipboardCheck size={18} /></span><div className="grow"><b>Awaiting mentor review</b><div className="xs muted">Weekly updates and certificates</div></div><Badge tone={d.pending_reviews ? 'b-info' : 'b-mute'}>{d.pending_reviews}</Badge></div>
              </div></div>
            <div className="card"><div className="card-head"><h3>Recent activity</h3><Link to="/admin/audit" className="link-btn small">View all</Link></div>
              {audit.isLoading ? <Skeleton h={120} r={14} /> : !audit.data?.logs.length ? <EmptyState kind="inbox" title="No activity yet" /> : (
                <div className="stack-sm">{audit.data.logs.map((l) => (
                  <div key={l.id} className="list-row"><div className="grow"><b className="small">{actionLabel(l.action)}</b><div className="xs muted">{(l.actor_id && audit.data.names[l.actor_id]) || 'System'}</div></div><span className="xs faint">{ago(l.created_at)}</span></div>))}</div>)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
