import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Download, Pencil, Search, UserCheck } from 'lucide-react';
import { friendlyError, q, supabase } from '@/lib/supabase';
import { downloadCsv } from '@/lib/csv';
import { durationLabel, fmtDate, INTERNSHIP_LABEL, INTERNSHIP_TONE, norm, uniqBy } from '@/lib/utils';
import type { StudentRow } from '@/lib/types';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useConfirm } from '@/components/ui/Confirm';
import { Avatar, Badge, KV, Pager, ProgressBar, SelectField, SkeletonList, TextField } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { StudentDocsActions } from '../shared/StudentDocsActions';
import { Combobox } from '@/components/ui/Combobox';
import { useDepartments } from '../student/data';
import { useAdminFaculty, useDirectory } from './data';

const PAGE = 15;
const distinct = (rows: StudentRow[], f: (s: StudentRow) => string | null) => uniqBy(rows, f).map((x) => x.label);

export default function Students() {
  const dir = useDirectory(); const [sel, setSel] = useState<StudentRow | null>(null);
  const [term, setTerm] = useState(''); const [branch, setBranch] = useState(''); const [company, setCompany] = useState(''); const [domain, setDomain] = useState('');
  const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const rows = useMemo(() => {
    const t = norm(term);
    return (dir.data ?? []).filter((s) => (!t || [s.full_name, s.email, s.roll_number, s.company_name, s.mentor_name].some((x) => norm(x).includes(t)))
      && (!branch || norm(s.branch) === norm(branch)) && (!company || norm(s.company_name) === norm(company)) && (!domain || norm(s.domain) === norm(domain))
      && (!status || (status === 'disabled' ? !s.is_active : status === 'none' ? !s.internship_id : s.internship_status === status)));
  }, [dir.data, term, branch, company, domain, status]);
  const all = dir.data ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const live = sel ? all.find((s) => s.student_id === sel.student_id) ?? sel : null;

  return (
    <div className="page">
      <div className="page-head"><div><h2>Students</h2><p>{all.length} registered · manage accounts, mentors and records.</p></div>
        <Button variant="soft" size="sm" icon={<Download />} disabled={!rows.length} onClick={() => downloadCsv(rows, [
          { header: 'Name', value: (s) => s.full_name }, { header: 'Email', value: (s) => s.email }, { header: 'Roll number', value: (s) => s.roll_number }, { header: 'Branch', value: (s) => s.branch },
          { header: 'Company', value: (s) => s.company_name }, { header: 'Domain', value: (s) => s.domain }, { header: 'Mentor', value: (s) => s.mentor_name }, { header: 'Status', value: (s) => s.is_active ? (s.internship_status ?? 'No internship') : 'Disabled' },
          { header: 'Weeks submitted', value: (s) => s.weeks_submitted }, { header: 'Weeks total', value: (s) => s.weeks_total }], 'students.csv')}>Export CSV</Button></div>
      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={term} onChange={(e) => reset(setTerm)(e.target.value)} placeholder="Search name, email, roll number, company, mentor" aria-label="Search students" /></label>
        <select className="select" value={branch} onChange={(e) => reset(setBranch)(e.target.value)} aria-label="Branch"><option value="">All branches</option>{distinct(all, (s) => s.branch).map((b) => <option key={b}>{b}</option>)}</select>
        <select className="select" value={company} onChange={(e) => reset(setCompany)(e.target.value)} aria-label="Company"><option value="">All companies</option>{distinct(all, (s) => s.company_name).map((b) => <option key={b}>{b}</option>)}</select>
        <select className="select" value={domain} onChange={(e) => reset(setDomain)(e.target.value)} aria-label="Domain"><option value="">All domains</option>{distinct(all, (s) => s.domain).map((b) => <option key={b}>{b}</option>)}</select>
        <select className="select" value={status} onChange={(e) => reset(setStatus)(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="active">In progress</option><option value="upcoming">Upcoming</option><option value="completed">Completed</option><option value="none">No internship yet</option><option value="disabled">Disabled accounts</option></select>
      </div>

      {dir.isLoading ? <SkeletonList n={6} /> : dir.error ? <ErrorState error={dir.error} onRetry={() => dir.refetch()} /> : rows.length === 0 ? (
        <div className="card"><EmptyState kind="search" title="No students found" text="Adjust the filters or search term." /></div>
      ) : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Roll no.</th><th>Branch</th><th>Company</th><th>Mentor</th><th>Status</th><th className="num">Progress</th></tr></thead><tbody>
          {shown.map((s) => (
            <tr key={s.student_id} className="click" onClick={() => setSel(s)}>
              <td><div className="row"><Avatar name={s.full_name} id={s.student_id} size="sm" /><div><b>{s.full_name}</b><div className="xs muted">{s.email}</div></div></div></td>
              <td>{s.roll_number ?? '—'}</td><td>{s.branch ?? '—'}</td><td>{s.company_name ?? <span className="faint">—</span>}</td>
              <td>{s.mentor_name ?? (s.assignment_status === 'pending' ? <Badge tone="b-warn" plain>Waiting for mentor</Badge> : <span className="faint">—</span>)}</td>
              <td>{!s.is_active ? <Badge tone="b-bad">Disabled</Badge> : s.internship_status ? <Badge tone={INTERNSHIP_TONE[s.internship_status]}>{INTERNSHIP_LABEL[s.internship_status]}</Badge> : <Badge tone="b-mute">No internship</Badge>}</td>
              <td className="num">{s.weeks_total ? `${s.weeks_submitted}/${s.weeks_total}` : '—'}</td>
            </tr>))}
        </tbody></table></div>
      )}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="students" />
      {live && <StudentDrawer s={live} onClose={() => setSel(null)} />}
    </div>
  );
}

function StudentDrawer({ s, onClose }: { s: StudentRow; onClose: () => void }) {
  const toast = useToast(); const qc = useQueryClient(); const confirm = useConfirm();
  const [edit, setEdit] = useState(false); const [assign, setAssign] = useState(false);
  const refresh = () => Promise.all(['admin-directory', 'admin-overview', 'admin-pending-assignments', 'admin-audit', 'admin-faculty'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  const toggle = async () => {
    const ok = await confirm({ title: s.is_active ? 'Disable this account?' : 'Re-enable this account?', danger: s.is_active, confirmLabel: s.is_active ? 'Disable' : 'Enable',
      message: s.is_active ? `${s.full_name} will be signed out of every protected page and can’t use the portal until you enable the account again. Their data is kept.` : `${s.full_name} will be able to sign in again.` });
    if (!ok) return;
    try { const { error } = await supabase.rpc('admin_set_account_active', { p_user: s.student_id, p_active: !s.is_active }); if (error) throw error; toast.success(s.is_active ? 'Account disabled' : 'Account enabled'); await refresh(); } catch (e) { toast.error(friendlyError(e)); }
  };
  return (
    <Modal drawer title={s.full_name} subtitle={s.email} onClose={onClose}>
      <div className="stack">
        <div className="row-wrap" style={{ gap: 6 }}>{!s.is_active && <Badge tone="b-bad">Disabled</Badge>}{s.internship_status && <Badge tone={INTERNSHIP_TONE[s.internship_status]}>{INTERNSHIP_LABEL[s.internship_status]}</Badge>}{s.internship_id && s.faculty_id && (!s.faculty_available || s.faculty_archived) && <Badge tone="b-warn">Mentor unavailable — reassign</Badge>}</div>
        <div className="card soft"><div className="spread" style={{ marginBottom: 8 }}><b>Profile</b><Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => setEdit(true)}>Edit</Button></div>
          <KV items={[['Roll number', s.roll_number], ['Department', s.department_code ?? s.branch], ['Registered', fmtDate(s.registered_at)]]} /></div>
        <div className="card soft"><b>Internship</b><div style={{ marginTop: 8 }}>{s.internship_id ? <KV items={[['Company', s.company_name], ['Domain', s.domain], ['Dates', `${fmtDate(s.start_date)} – ${fmtDate(s.end_date)}`], ['Duration', s.start_date && s.end_date ? durationLabel(s.start_date, s.end_date) : '—'], ['Academic year', s.academic_year]]} /> : <p className="muted small">The student hasn’t registered an internship yet.</p>}</div></div>
        {s.internship_id && <div className="card soft"><div className="spread" style={{ marginBottom: 8 }}><b>Mentor</b><Button size="xs" variant="soft" icon={<UserCheck />} onClick={() => setAssign(true)}>{s.faculty_id || s.mentor_id ? 'Reassign' : 'Assign'}</Button></div>
          {s.faculty_id ? <KV items={[['Faculty mentor', s.faculty_name], ['Department', s.department_code], ['Mentor login', s.mentor_id ? 'Linked' : 'Not linked yet']]} /> : s.mentor_id ? <KV items={[['Name', s.mentor_name], ['Email', s.mentor_email]]} /> : <p className="small muted">No mentor assigned.</p>}
          {s.faculty_id && !s.mentor_id && <p className="xs muted" style={{ marginTop: 8 }}>The student is saved against this faculty record. The mentor sees them automatically as soon as they sign up and pick their name.</p>}
          <div style={{ marginTop: 14 }}><div className="spread xs muted" style={{ marginBottom: 6 }}><span>Weekly updates submitted</span><b className="mono">{s.weeks_submitted}/{s.weeks_total ?? 0}</b></div><ProgressBar value={s.weeks_total ? (s.weeks_submitted / s.weeks_total) * 100 : 0} tone="accent" /></div></div>}
        {s.internship_id && <div className="card soft"><b>Documents &amp; reports</b><div style={{ marginTop: 10 }}><StudentDocsActions studentId={s.student_id} name={s.full_name} /></div></div>}
        <Button variant={s.is_active ? 'danger' : 'ok'} icon={s.is_active ? <Ban /> : <CheckCircle2 />} onClick={toggle}>{s.is_active ? 'Disable account' : 'Enable account'}</Button>
      </div>
      {edit && <EditStudent s={s} onClose={() => setEdit(false)} onSaved={refresh} />}
      {assign && <AssignMentor s={s} onClose={() => setAssign(false)} onSaved={refresh} />}
    </Modal>
  );
}

function EditStudent({ s, onClose, onSaved }: { s: StudentRow; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const toast = useToast(); const [f, setF] = useState({ full_name: s.full_name, branch: s.branch ?? '', roll_number: s.roll_number ?? '' }); const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.full_name.trim().length < 2) return toast.error('Enter the student’s full name.');
    setBusy(true);
    try { await q(supabase.from('profiles').update({ full_name: f.full_name.trim(), branch: f.branch.trim() || null, roll_number: f.roll_number.trim() || null }).eq('id', s.student_id).select('id')); toast.success('Student updated'); await onSaved(); onClose(); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <Modal size="sm" title="Edit student" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="stack-sm"><TextField label="Full name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /><TextField label="Branch" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} /><TextField label="Roll number" value={f.roll_number} onChange={(e) => setF({ ...f, roll_number: e.target.value })} /></div>
    </Modal>
  );
}

export function AssignMentor({ s, onClose, onSaved }: { s: Pick<StudentRow, 'student_id' | 'full_name' | 'faculty_id' | 'department_code'>; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const toast = useToast(); const fac = useAdminFaculty(); const depts = useDepartments();
  const [dept, setDept] = useState(s.department_code ?? ''); const [faculty, setFaculty] = useState(s.faculty_id ?? ''); const [busy, setBusy] = useState(false);
  const options = (fac.data ?? []).filter((f) => !f.is_archived && f.is_available && (!dept || f.department_code === dept));
  const go = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_assign_faculty', { p_student: s.student_id, p_faculty: faculty }); if (error) throw error;
      toast.success(data === 'active' ? 'Mentor assigned' : 'Saved — the mentor will see the student once their login is linked'); await onSaved(); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <Modal size="sm" title={s.faculty_id ? 'Reassign mentor' : 'Assign mentor'} subtitle={s.full_name} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!faculty || faculty === s.faculty_id} onClick={go}>Confirm</Button></>}>
      <div className="stack-sm">
        <SelectField label="Department" value={dept} onChange={(e) => { setDept(e.target.value); setFaculty(''); }}><option value="">All departments</option>{(depts.data ?? []).map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}</SelectField>
        <Combobox label="Faculty mentor" value={faculty} onChange={setFaculty} loading={fac.isLoading} placeholder="Choose a faculty member…" searchPlaceholder="Search faculty…" emptyText="No available faculty in this department."
          options={options.map((f) => ({ value: f.id, label: f.full_name, hint: f.department_code }))} hint="Future weekly updates and certificates go to the new mentor; the review history stays as it was." />
      </div>
    </Modal>
  );
}
