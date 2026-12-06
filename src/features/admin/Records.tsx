import { useMemo, useState } from 'react';
import { Download, FileText, Search } from 'lucide-react';
import { downloadBlob, downloadCsv } from '@/lib/csv';
import { durationLabel, fmtDate, INTERNSHIP_LABEL, INTERNSHIP_TONE, norm, uniqBy } from '@/lib/utils';
import type { StudentRow } from '@/lib/types';
import { useToast } from '@/context/ToastContext';
import { friendlyError } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Badge, Pager, ProgressBar, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { useDirectory } from './data';

const PAGE = 15;
export const recordCols = [
  { header: 'Student', value: (s: StudentRow) => s.full_name }, { header: 'Roll number', value: (s: StudentRow) => s.roll_number }, { header: 'Email', value: (s: StudentRow) => s.email },
  { header: 'Branch', value: (s: StudentRow) => s.branch }, { header: 'Company', value: (s: StudentRow) => s.company_name }, { header: 'Domain', value: (s: StudentRow) => s.domain },
  { header: 'Mentor', value: (s: StudentRow) => s.mentor_name ?? s.requested_mentor_name }, { header: 'Start', value: (s: StudentRow) => s.start_date }, { header: 'End', value: (s: StudentRow) => s.end_date },
  { header: 'Academic year', value: (s: StudentRow) => s.academic_year }, { header: 'Status', value: (s: StudentRow) => (s.internship_status ? INTERNSHIP_LABEL[s.internship_status] : '') },
  { header: 'Weeks submitted', value: (s: StudentRow) => s.weeks_submitted }, { header: 'Weeks total', value: (s: StudentRow) => s.weeks_total }, { header: 'Weeks reviewed', value: (s: StudentRow) => s.weeks_reviewed },
];
const opts = (rows: StudentRow[], f: (s: StudentRow) => string | null) => uniqBy(rows, f).map((x) => x.label);

export default function Records() {
  const dir = useDirectory(); const toast = useToast();
  const [f, setF] = useState({ term: '', year: '', branch: '', company: '', domain: '', status: '', mentor: '' }); const [page, setPage] = useState(1); const [busy, setBusy] = useState(false);
  const base = useMemo(() => (dir.data ?? []).filter((s) => s.internship_id), [dir.data]);
  const set = (k: keyof typeof f) => (v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  const rows = useMemo(() => { const t = norm(f.term); return base.filter((s) => (!t || [s.full_name, s.roll_number, s.email, s.company_name].some((x) => norm(x).includes(t)))
    && (!f.year || s.academic_year === f.year) && (!f.branch || norm(s.branch) === norm(f.branch)) && (!f.company || norm(s.company_name) === norm(f.company)) && (!f.domain || norm(s.domain) === norm(f.domain))
    && (!f.status || s.internship_status === f.status) && (!f.mentor || norm(s.mentor_name ?? s.requested_mentor_name) === norm(f.mentor))); }, [base, f]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const exportPdf = async () => {
    setBusy(true);
    try { const { buildTablePdf } = await import('@/lib/pdf');
      downloadBlob(await buildTablePdf('Internship records', `${rows.length} record(s)`, ['Student', 'Roll no.', 'Branch', 'Company', 'Domain', 'Mentor', 'Dates', 'Status', 'Weeks'],
        rows.map((s) => [s.full_name, s.roll_number ?? '', s.branch ?? '', s.company_name ?? '', s.domain ?? '', s.mentor_name ?? s.requested_mentor_name ?? '', `${fmtDate(s.start_date)} - ${fmtDate(s.end_date)}`, s.internship_status ? INTERNSHIP_LABEL[s.internship_status] : '', `${s.weeks_submitted}/${s.weeks_total ?? 0}`])), 'internship-records.pdf');
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };
  const sel = (k: keyof typeof f, label: string, values: string[]) => <select className="select" value={f[k]} onChange={(e) => set(k)(e.target.value)} aria-label={label}><option value="">{label}</option>{values.map((v) => <option key={v}>{v}</option>)}</select>;

  return (
    <div className="page">
      <div className="page-head"><div><h2>Internship records</h2><p>{base.length} internship{base.length === 1 ? '' : 's'} on file.</p></div>
        <div className="row-wrap"><Button variant="soft" size="sm" icon={<Download />} disabled={!rows.length} onClick={() => downloadCsv(rows, recordCols, 'internship-records.csv')}>CSV</Button><Button variant="soft" size="sm" icon={<FileText />} loading={busy} disabled={!rows.length} onClick={exportPdf}>PDF</Button></div></div>
      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={f.term} onChange={(e) => set('term')(e.target.value)} placeholder="Search student, roll number, company" aria-label="Search records" /></label>
        {sel('year', 'Academic year', opts(base, (s) => s.academic_year).reverse())}{sel('branch', 'All branches', opts(base, (s) => s.branch))}{sel('company', 'All companies', opts(base, (s) => s.company_name))}{sel('domain', 'All domains', opts(base, (s) => s.domain))}
        {sel('mentor', 'All mentors', opts(base, (s) => s.mentor_name ?? s.requested_mentor_name))}
        <select className="select" value={f.status} onChange={(e) => set('status')(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="active">In progress</option><option value="upcoming">Upcoming</option><option value="completed">Completed</option></select>
      </div>
      {dir.isLoading ? <SkeletonList n={6} /> : dir.error ? <ErrorState error={dir.error} onRetry={() => dir.refetch()} /> : rows.length === 0 ? <div className="card"><EmptyState kind="search" title="No records match" text="Adjust the filters to see more internships." /></div> : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Company</th><th>Domain</th><th>Mentor</th><th>Dates</th><th>Status</th><th style={{ minWidth: 120 }}>Progress</th></tr></thead><tbody>
          {shown.map((s) => (<tr key={s.student_id}><td><b>{s.full_name}</b><div className="xs muted">{[s.roll_number, s.branch].filter(Boolean).join(' · ')}</div></td><td>{s.company_name}</td><td>{s.domain}</td>
            <td>{s.mentor_name ?? <span className="muted">{s.requested_mentor_name} <Badge tone="b-warn" plain>unassigned</Badge></span>}</td>
            <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(s.start_date)} – {fmtDate(s.end_date)}<div className="xs">{s.start_date && s.end_date ? durationLabel(s.start_date, s.end_date) : ''}</div></td>
            <td>{s.internship_status && <Badge tone={INTERNSHIP_TONE[s.internship_status]}>{INTERNSHIP_LABEL[s.internship_status]}</Badge>}</td>
            <td><div className="xs muted mono">{s.weeks_submitted}/{s.weeks_total ?? 0}</div><ProgressBar value={s.weeks_total ? (s.weeks_submitted / s.weeks_total) * 100 : 0} tone="accent" /></td></tr>))}
        </tbody></table></div>)}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="records" />
    </div>
  );
}
