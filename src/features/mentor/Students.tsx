import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutGrid, Rows3, Search } from 'lucide-react';
import { Avatar, Badge, Pager, ProgressBar, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { durationLabel, INTERNSHIP_LABEL, INTERNSHIP_TONE, norm } from '@/lib/utils';
import { useMyStudents } from './data';

const PAGE = 12;
export default function Students() {
  const nav = useNavigate(); const [sp] = useSearchParams();
  const list = useMyStudents();
  const [term, setTerm] = useState(sp.get('q') ?? ''); const [view, setView] = useState<'cards' | 'table'>('cards'); const [page, setPage] = useState(1);
  const [sort, setSort] = useState<'name' | 'pending' | 'progress'>('name');
  const rows = useMemo(() => {
    const t = norm(term);
    const r = (list.data ?? []).filter((s) => !t || [s.full_name, s.roll_number, s.company_name, s.branch, s.domain].some((x) => norm(x).includes(t)));
    return r.sort((a, b) => sort === 'pending' ? b.pending_reviews - a.pending_reviews : sort === 'progress' ? (a.weeks_submitted / (a.weeks_total || 1)) - (b.weeks_submitted / (b.weeks_total || 1)) : a.full_name.localeCompare(b.full_name));
  }, [list.data, term, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const shown = rows.slice((page - 1) * PAGE, page * PAGE);

  return (
    <div className="page">
      <div className="page-head"><div><h2>My students</h2><p>Everyone currently assigned to you.</p></div></div>
      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} placeholder="Search name, roll number, company, branch" aria-label="Search students" /></label>
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort"><option value="name">Sort: Name</option><option value="pending">Sort: Pending reviews</option><option value="progress">Sort: Least progress</option></select>
        <div className="tabs" style={{ marginLeft: 'auto' }}><button className={`tab ${view === 'cards' ? 'on' : ''}`} onClick={() => setView('cards')} aria-label="Card view"><LayoutGrid size={16} /></button><button className={`tab ${view === 'table' ? 'on' : ''}`} onClick={() => setView('table')} aria-label="Table view"><Rows3 size={16} /></button></div>
      </div>

      {list.isLoading ? <SkeletonList n={4} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : rows.length === 0 ? (
        <div className="card"><EmptyState kind={term ? 'search' : 'people'} title={term ? 'No students match your search' : 'No students assigned yet'} text={term ? 'Try a different name, roll number or company.' : 'Students show up here when they name you as their mentor (and you’re approved) or when an administrator assigns them.'} /></div>
      ) : view === 'cards' ? (
        <div className="grid auto">{shown.map((s) => (
          <button key={s.student_id} className="card hover" style={{ textAlign: 'left' }} onClick={() => nav(`/mentor/students/${s.student_id}`)}>
            <div className="row"><Avatar name={s.full_name} id={s.student_id} size="md" /><div className="grow" style={{ minWidth: 0 }}><b className="truncate" style={{ display: 'block' }}>{s.full_name}</b><span className="xs muted">{[s.roll_number && `Roll ${s.roll_number}`, s.branch].filter(Boolean).join(' · ') || '—'}</span></div>
              {s.internship_status && <Badge tone={INTERNSHIP_TONE[s.internship_status]}>{INTERNSHIP_LABEL[s.internship_status]}</Badge>}</div>
            <div style={{ margin: '14px 0 12px' }}><div className="small"><b>{s.company_name ?? 'No internship yet'}</b></div><div className="xs muted">{s.domain}{s.start_date && s.end_date ? ` · ${durationLabel(s.start_date, s.end_date)}` : ''}</div></div>
            <div className="spread xs muted" style={{ marginBottom: 6 }}><span>Submissions</span><b className="mono">{s.weeks_submitted}/{s.weeks_total ?? 0}</b></div>
            <ProgressBar value={s.weeks_total ? (s.weeks_submitted / s.weeks_total) * 100 : 0} tone="accent" />
            <div className="row-wrap" style={{ marginTop: 12, gap: 6 }}>{s.pending_reviews > 0 && <Badge tone="b-info">{s.pending_reviews} to review</Badge>}{s.needs_revision > 0 && <Badge tone="b-warn">{s.needs_revision} revision</Badge>}{!s.pending_reviews && !s.needs_revision && <span className="xs faint">Nothing pending</span>}</div>
          </button>
        ))}</div>
      ) : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Roll no.</th><th>Branch</th><th>Company</th><th>Domain</th><th>Duration</th><th className="num">Submitted</th><th className="num">Pending</th></tr></thead><tbody>
          {shown.map((s) => <tr key={s.student_id} className="click" onClick={() => nav(`/mentor/students/${s.student_id}`)}>
            <td><div className="row"><Avatar name={s.full_name} id={s.student_id} size="sm" /><b>{s.full_name}</b></div></td><td>{s.roll_number ?? '—'}</td><td>{s.branch ?? '—'}</td><td>{s.company_name ?? '—'}</td><td>{s.domain ?? '—'}</td>
            <td className="muted">{s.start_date && s.end_date ? durationLabel(s.start_date, s.end_date) : '—'}</td><td className="num">{s.weeks_submitted}/{s.weeks_total ?? 0}</td><td className="num">{s.pending_reviews || '—'}</td></tr>)}
        </tbody></table></div>
      )}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="students" />
    </div>
  );
}
