import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { categoryLabel, uniqBy } from '@/lib/utils';
import { Skeleton, StatCard } from '@/components/ui/primitives';
import { ErrorState, EmptyState } from '@/components/ui/EmptyState';
import { BarsChart, Donut, StackedBars, TrendChart } from '@/components/ui/Charts';
import { GraduationCap, ListChecks, Percent, Trophy } from 'lucide-react';
import { useDirectory } from './data';

interface Datum { label: string; value: number }
interface Summary {
  by_branch: Datum[]; by_company: Datum[]; by_domain: Datum[]; certificates_by_month: Datum[]; achievements_by_category: Datum[]; completion: Datum[];
  weekly_completion: { label: string; submitted: number; total: number }[]; mentor_review: { label: string; reviewed: number; pending: number }[];
  totals: { students: number; weeks_total: number; weeks_submitted: number; completed: number };
}
const STATUS = { upcoming: 'Upcoming', active: 'In progress', completed: 'Completed' } as Record<string, string>;

export default function Analytics() {
  const dir = useDirectory(); const [branch, setBranch] = useState(''); const [year, setYear] = useState('');
  const branches = useMemo(() => uniqBy(dir.data ?? [], (s) => s.branch).map((x) => x.label), [dir.data]);
  const years = useMemo(() => [...new Set((dir.data ?? []).map((s) => s.academic_year).filter(Boolean) as string[])].sort().reverse(), [dir.data]);
  const res = useQuery({ queryKey: ['admin-analytics', branch, year], queryFn: async () => { const { data, error } = await supabase.rpc('analytics_summary', { p_branch: branch || null, p_year: year || null }); if (error) throw error; return data as Summary; } });
  const d = res.data;
  const pct = d && d.totals.weeks_total ? Math.round((d.totals.weeks_submitted / d.totals.weeks_total) * 100) : 0;
  return (
    <div className="page">
      <div className="page-head"><div><h2>Analytics</h2><p>Internship participation and engagement across the college.</p></div>
        <div className="toolbar" style={{ margin: 0 }}>
          <select className="select" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Academic year"><option value="">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
          <select className="select" value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch"><option value="">All branches</option>{branches.map((b) => <option key={b}>{b}</option>)}</select></div></div>
      {res.isLoading ? <Skeleton h={320} r={20} /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : !d || d.totals.students === 0 ? <div className="card"><EmptyState kind="search" title="No data for this selection" text="Analytics appear once students register their internships." /></div> : (
        <>
          <div className="grid auto">
            <StatCard tint="lav" icon={<GraduationCap />} label="Students with internships" value={d.totals.students} />
            <StatCard tint="mint" icon={<Trophy />} label="Completed" value={d.totals.completed} sub={`${Math.round((d.totals.completed / d.totals.students) * 100)}% of students`} />
            <StatCard tint="peach" icon={<ListChecks />} label="Weekly updates" value={d.totals.weeks_submitted} sub={`of ${d.totals.weeks_total} expected`} />
            <StatCard tint="sky" icon={<Percent />} label="Submission rate" value={`${pct}%`} sub="submitted vs. expected" />
          </div>
          <div className="grid cols-2">
            <div className="card"><div className="card-head"><h3>Students by branch</h3></div><BarsChart data={d.by_branch} /></div>
            <div className="card"><div className="card-head"><h3>Internship status</h3></div><Donut data={d.completion.map((c) => ({ label: STATUS[c.label] ?? c.label, value: c.value }))} /></div>
            <div className="card"><div className="card-head"><h3>Top companies</h3></div><BarsChart horizontal data={d.by_company} color="var(--c2)" /></div>
            <div className="card"><div className="card-head"><h3>Domains</h3></div><BarsChart horizontal data={d.by_domain} color="var(--c3)" /></div>
            <div className="card"><div className="card-head"><h3>Weekly-update completion by branch</h3></div>
              <StackedBars data={d.weekly_completion.map((w) => ({ label: w.label, Submitted: w.submitted, Remaining: Math.max(0, w.total - w.submitted) }))} keys={[{ key: 'Submitted', name: 'Submitted', color: 'var(--c3)' }, { key: 'Remaining', name: 'Remaining', color: 'var(--c5)' }]} /></div>
            <div className="card"><div className="card-head"><h3>Mentor review load</h3></div>
              <StackedBars data={d.mentor_review.map((m) => ({ label: m.label, Reviewed: m.reviewed, Pending: m.pending }))} keys={[{ key: 'Reviewed', name: 'Reviewed', color: 'var(--c1)' }, { key: 'Pending', name: 'Pending', color: 'var(--c2)' }]} /></div>
            <div className="card"><div className="card-head"><h3>Certificates uploaded</h3><span className="xs muted">Last 12 months</span></div>{d.certificates_by_month.length ? <TrendChart data={d.certificates_by_month} name="Certificates" color="var(--c4)" /> : <p className="muted small">No uploads in this period.</p>}</div>
            <div className="card"><div className="card-head"><h3>Achievements by category</h3></div>{d.achievements_by_category.length ? <Donut small data={d.achievements_by_category.map((c) => ({ label: categoryLabel(c.label), value: c.value }))} /> : <p className="muted small">No achievements logged.</p>}</div>
          </div>
        </>)}
    </div>
  );
}
