import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { fetchAll, friendlyError, supabase } from '@/lib/supabase';
import { downloadBlob, downloadCsv, type CsvColumn } from '@/lib/csv';
import { categoryLabel, fmtDate, INTERNSHIP_LABEL, norm, VERIFY_LABEL } from '@/lib/utils';
import type { Achievement, StudentRow, UploadedFile } from '@/lib/types';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Alert, Avatar, SelectField, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { StudentDocsActions } from '../shared/StudentDocsActions';
import { useDirectory } from './data';

type Kind = 'individual' | 'branch' | 'company' | 'mentor' | 'achievements' | 'certificates' | 'completion';
const KINDS: { value: Kind; label: string; text: string }[] = [
  { value: 'individual', label: 'Individual student report', text: 'A consolidated PDF with the student’s details, weekly updates, reviews and every uploaded document.' },
  { value: 'branch', label: 'Branch-wise report', text: 'Students, internships and submission progress, ordered by branch.' },
  { value: 'company', label: 'Company-wise report', text: 'Which students interned where, ordered by company.' },
  { value: 'mentor', label: 'Mentor-wise report', text: 'Each mentor’s students and review workload.' },
  { value: 'achievements', label: 'Achievement report', text: 'All achievements with category, organisation and verification state.' },
  { value: 'certificates', label: 'Certificate report', text: 'Every uploaded certificate file with owner and verification state.' },
  { value: 'completion', label: 'Internship completion report', text: 'Completion status and weekly-update submission rate for each internship.' },
];
interface Table { head: string[]; body: (string | number)[][]; title: string }
type AchRow = Achievement & { student: { full_name: string; roll_number: string | null; branch: string | null } | null };
const pct = (a: number, b: number | null) => (b ? `${Math.round((a / b) * 100)}%` : '—');

export default function Reports() {
  const toast = useToast(); const dir = useDirectory();
  const [kind, setKind] = useState<Kind>('branch'); const [student, setStudent] = useState(''); const [busy, setBusy] = useState(false);
  const needAch = kind === 'achievements' || kind === 'certificates';
  const ach = useQuery({ queryKey: ['report-ach'], enabled: needAch, queryFn: () => fetchAll<AchRow>((a, b) => supabase.from('achievements').select('*, student:profiles!achievements_student_id_fkey(full_name, roll_number, branch)').order('created_at', { ascending: false }).range(a, b)) as Promise<AchRow[]> });
  const files = useQuery({ queryKey: ['report-files'], enabled: kind === 'certificates', queryFn: () => fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').in('kind', ['certificate', 'achievement']).order('created_at', { ascending: false }).range(a, b)) });
  const students = dir.data;
  const withInt = useMemo(() => (students ?? []).filter((s) => s.internship_id), [students]);
  const chosen = (students ?? []).find((s) => s.student_id === student);

  const table = useMemo<Table | null>(() => {
    const row = (s: StudentRow) => [s.full_name, s.roll_number ?? '', s.branch ?? '', s.company_name ?? '', s.domain ?? '', s.mentor_name ?? s.requested_mentor_name ?? '', s.internship_status ? INTERNSHIP_LABEL[s.internship_status] : '', `${s.weeks_submitted}/${s.weeks_total ?? 0}`];
    const head = ['Student', 'Roll no.', 'Branch', 'Company', 'Domain', 'Mentor', 'Status', 'Weeks'];
    const sorted = (f: (s: StudentRow) => string) => [...withInt].sort((a, b) => f(a).localeCompare(f(b)) || a.full_name.localeCompare(b.full_name));
    switch (kind) {
      case 'branch': return { title: 'Branch-wise internship report', head, body: sorted((s) => norm(s.branch)).map(row) };
      case 'company': return { title: 'Company-wise internship report', head, body: sorted((s) => norm(s.company_name)).map(row) };
      case 'mentor': return { title: 'Mentor-wise report', head: ['Mentor', 'Student', 'Roll no.', 'Company', 'Weeks submitted', 'Reviewed', 'Pending review'],
        body: sorted((s) => norm(s.mentor_name ?? s.requested_mentor_name ?? 'zzz')).map((s) => [s.mentor_name ?? `${s.requested_mentor_name ?? 'Unassigned'} (unassigned)`, s.full_name, s.roll_number ?? '', s.company_name ?? '', s.weeks_submitted, s.weeks_reviewed, s.pending_reviews]) };
      case 'completion': return { title: 'Internship completion report', head: ['Student', 'Roll no.', 'Branch', 'Company', 'Start', 'End', 'Status', 'Submitted', 'Expected', 'Rate'],
        body: sorted((s) => s.internship_status ?? '').map((s) => [s.full_name, s.roll_number ?? '', s.branch ?? '', s.company_name ?? '', fmtDate(s.start_date), fmtDate(s.end_date), s.internship_status ? INTERNSHIP_LABEL[s.internship_status] : '', s.weeks_submitted, s.weeks_total ?? 0, pct(s.weeks_submitted, s.weeks_total)]) };
      case 'achievements': return ach.data ? { title: 'Student achievement report', head: ['Student', 'Roll no.', 'Branch', 'Achievement', 'Category', 'Organisation', 'Date', 'Verification'],
        body: ach.data.map((a) => [a.student?.full_name ?? '', a.student?.roll_number ?? '', a.student?.branch ?? '', a.title, categoryLabel(a.category), a.organisation, fmtDate(a.achieved_on), VERIFY_LABEL[a.verification_status]]) } : null;
      case 'certificates': {
        if (!ach.data || !files.data) return null;
        const byId = new Map(ach.data.map((a) => [a.id, a])); const owner = new Map((students ?? []).map((s) => [s.student_id, s]));
        return { title: 'Certificate report', head: ['Student', 'Roll no.', 'File', 'Achievement', 'Category', 'Uploaded', 'Verification'],
          body: files.data.map((f) => { const a = f.achievement_id ? byId.get(f.achievement_id) : undefined; const o = owner.get(f.owner_id);
            return [o?.full_name ?? '', o?.roll_number ?? '', f.original_name, a?.title ?? '(internship certificate)', a ? categoryLabel(a.category) : 'Internship completion', fmtDate(f.created_at), a ? VERIFY_LABEL[a.verification_status] : '—']; }) };
      }
      default: return null;
    }
  }, [kind, withInt, ach.data, files.data, students]);

  const loading = kind !== 'individual' && (dir.isLoading || (needAch && ach.isLoading) || (kind === 'certificates' && files.isLoading));
  const error = dir.error || (needAch && ach.error) || (kind === 'certificates' && files.error);
  const slug = (table?.title ?? 'report').toLowerCase().replace(/\W+/g, '-');
  const csv = () => table && downloadCsv(table.body, table.head.map((h, i): CsvColumn<(string | number)[]> => ({ header: h, value: (r) => r[i] })), `${slug}.csv`);
  const pdf = async () => {
    if (!table) return; setBusy(true);
    try { const { buildTablePdf } = await import('@/lib/pdf'); downloadBlob(await buildTablePdf(table.title, `${table.body.length} row(s)`, table.head, table.body), `${slug}.pdf`); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };
  const info = KINDS.find((k) => k.value === kind)!;

  return (
    <div className="page">
      <div className="page-head"><div><h2>Reports</h2><p>Generate and export reports as PDF or CSV.</p></div></div>
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="card"><div className="stack-sm"><SelectField label="Report type" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</SelectField><p className="small muted">{info.text}</p></div></div>
        {kind === 'individual' ? (
          <div className="card"><div className="stack-sm"><SelectField label="Student" value={student} onChange={(e) => setStudent(e.target.value)}><option value="">Choose a student…</option>{withInt.map((s) => <option key={s.student_id} value={s.student_id}>{s.full_name}{s.roll_number ? ` — ${s.roll_number}` : ''}</option>)}</SelectField>
            {chosen ? <><div className="row"><Avatar name={chosen.full_name} id={chosen.student_id} size="sm" /><div className="small"><b>{chosen.company_name}</b><div className="muted">{chosen.domain}</div></div></div><StudentDocsActions studentId={chosen.student_id} name={chosen.full_name} /></> : <p className="small muted">Only students who registered an internship are listed.</p>}</div></div>
        ) : (
          <div className="card"><div className="spread"><div><b>{table ? `${table.body.length} row${table.body.length === 1 ? '' : 's'}` : '—'}</b><div className="xs muted">Ready to export</div></div>
            <div className="row-wrap"><Button variant="soft" size="sm" icon={<Download />} disabled={!table?.body.length} onClick={csv}>CSV</Button><Button size="sm" icon={<FileText />} loading={busy} disabled={!table?.body.length} onClick={pdf}>PDF</Button></div></div></div>
        )}
      </div>
      {kind === 'individual' ? <Alert>Individual reports merge uploaded certificates and documents into one PDF. Images are converted into PDF pages; anything that can’t be merged is listed at the end of the report.</Alert>
        : loading ? <SkeletonList n={5} /> : error ? <ErrorState error={error} onRetry={() => { void dir.refetch(); void ach.refetch(); void files.refetch(); }} /> : !table || table.body.length === 0 ? <div className="card"><EmptyState kind="files" title="No data for this report yet" /></div> : (
          <div className="table-wrap"><table className="tbl"><thead><tr>{table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
            {table.body.slice(0, 100).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c === '' ? <span className="faint">—</span> : c}</td>)}</tr>)}</tbody></table>
            {table.body.length > 100 && <div className="small muted" style={{ padding: 14 }}>Showing the first 100 of {table.body.length} rows — exports include everything.</div>}</div>)}
    </div>
  );
}
