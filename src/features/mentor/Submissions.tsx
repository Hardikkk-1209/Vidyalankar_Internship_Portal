import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Avatar, Badge, Chips, Pager, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ago, fmtDate, norm, WEEKLY_LABEL, WEEKLY_TONE } from '@/lib/utils';
import { useSubmissions } from './data';

const PAGE = 15;
export default function Submissions({ mode }: { mode: 'pending' | 'reviewed' }) {
  const nav = useNavigate();
  const list = useSubmissions('all');
  const [term, setTerm] = useState(''); const [filter, setFilter] = useState<'all' | 'reviewed' | 'needs_revision'>('all'); const [page, setPage] = useState(1);
  const [sort, setSort] = useState<'new' | 'old'>(mode === 'pending' ? 'old' : 'new');

  const base = useMemo(() => (list.data ?? []).filter((s) => (mode === 'pending' ? s.status === 'pending_review' : s.status === 'reviewed' || s.status === 'needs_revision')), [list.data, mode]);
  const rows = useMemo(() => {
    const t = norm(term);
    return base.filter((s) => (mode === 'pending' || filter === 'all' || s.status === filter) && (!t || [s.student?.full_name, s.student?.roll_number, s.work_completed].some((x) => norm(x).includes(t))))
      .sort((a, b) => (sort === 'new' ? 1 : -1) * (+new Date(b.updated_at) - +new Date(a.updated_at)));
  }, [base, term, filter, sort, mode]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));

  return (
    <div className="page">
      <div className="page-head"><div><h2>{mode === 'pending' ? 'Pending reviews' : 'Reviewed submissions'}</h2><p>{mode === 'pending' ? 'Weekly updates waiting for your feedback — oldest first.' : 'Everything you’ve already reviewed, including revision requests.'}</p></div></div>
      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} placeholder="Search student, roll number or text" aria-label="Search submissions" /></label>
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'old')} aria-label="Sort"><option value="old">Oldest first</option><option value="new">Newest first</option></select>
      </div>
      {mode === 'reviewed' && <Chips value={filter} onChange={(f) => { setFilter(f); setPage(1); }} options={[{ value: 'all', label: 'All', count: base.length }, { value: 'reviewed', label: 'Reviewed', count: base.filter((s) => s.status === 'reviewed').length }, { value: 'needs_revision', label: 'Needs revision', count: base.filter((s) => s.status === 'needs_revision').length }]} />}

      {list.isLoading ? <SkeletonList n={5} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : rows.length === 0 ? (
        <div className="card"><EmptyState kind={mode === 'pending' ? 'inbox' : 'reviews'} title={term ? 'Nothing matches your search' : mode === 'pending' ? 'No pending reviews' : 'No reviewed submissions yet'} text={mode === 'pending' && !term ? 'You’re all caught up. New submissions appear here as students send them.' : undefined} /></div>
      ) : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Week</th><th>Status</th><th>Submitted</th><th>Summary</th></tr></thead><tbody>
          {rows.slice((page - 1) * PAGE, page * PAGE).map((s) => (
            <tr key={s.id} className="click" onClick={() => nav(`/mentor/review/${s.id}`)}>
              <td><div className="row"><Avatar name={s.student?.full_name} id={s.student_id} size="sm" /><div><b>{s.student?.full_name}</b><div className="xs muted">{s.student?.roll_number ? `Roll ${s.student.roll_number}` : ''}</div></div></div></td>
              <td style={{ whiteSpace: 'nowrap' }}><b>M{s.month_no} · W{s.week_no}</b></td>
              <td><div className="row-wrap" style={{ gap: 6 }}><Badge tone={WEEKLY_TONE[s.status]}>{WEEKLY_LABEL[s.status]}</Badge>{s.revision_no > 1 && <Badge tone="b-warn" plain>Revised ×{s.revision_no - 1}</Badge>}</div></td>
              <td className="muted" style={{ whiteSpace: 'nowrap' }} title={fmtDate(s.submitted_at)}>{s.submitted_at ? ago(s.submitted_at) : '—'}</td>
              <td className="muted" style={{ maxWidth: 360 }}><span className="truncate" style={{ display: 'block' }}>{s.work_completed}</span></td>
            </tr>))}
        </tbody></table></div>
      )}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="submissions" />
    </div>
  );
}
