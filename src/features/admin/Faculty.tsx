import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Link2, Pencil, Plus, Search, Trash2, UserX } from 'lucide-react';
import { friendlyError, supabase } from '@/lib/supabase';
import { norm } from '@/lib/utils';
import type { Faculty as FacultyRec } from '@/lib/types';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useConfirm } from '@/components/ui/Confirm';
import { Alert, Badge, Chips, Pager, SelectField, SkeletonList, Switch, TextField } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { useDepartments } from '../student/data';
import { FACULTY_KEYS, useAdminFaculty, useDirectory, useMentorProfiles } from './data';

const PAGE = 20;

export default function Faculty() {
  const fac = useAdminFaculty(); const dir = useDirectory(); const depts = useDepartments(); const mentors = useMentorProfiles();
  const toast = useToast(); const qc = useQueryClient(); const confirm = useConfirm();
  const [dept, setDept] = useState('all'); const [term, setTerm] = useState(''); const [showArchived, setShowArchived] = useState(false);
  const [only, setOnly] = useState<'all' | 'unavailable' | 'attention'>('all'); const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<FacultyRec | 'new' | null>(null); const [linking, setLinking] = useState<FacultyRec | null>(null); const [away, setAway] = useState<FacultyRec | null>(null);

  const refresh = () => Promise.all(FACULTY_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
  const all = fac.data ?? [];
  const live = all.filter((f) => !f.is_archived);
  const count = useMemo(() => { const m = new Map<string, number>(); (dir.data ?? []).forEach((s) => s.faculty_id && m.set(s.faculty_id, (m.get(s.faculty_id) ?? 0) + 1)); return m; }, [dir.data]);
  const needs = (f: FacultyRec) => (!f.is_available || f.is_archived) && (count.get(f.id) ?? 0) > 0;
  const mentorOf = useMemo(() => new Map((mentors.data ?? []).map((m) => [m.id, m])), [mentors.data]);

  const rows = useMemo(() => {
    const t = norm(term);
    return all.filter((f) => (showArchived || !f.is_archived) && (dept === 'all' || f.department_code === dept)
      && (!t || [f.full_name, f.email, f.designation].some((x) => norm(x).includes(t)))
      && (only === 'all' || (only === 'unavailable' ? !f.is_available : needs(f))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, dept, term, showArchived, only, count]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const attention = all.filter(needs);

  const setAvail = async (f: FacultyRec, available: boolean, note: string | null) => {
    const { data, error } = await supabase.rpc('admin_set_faculty_availability', { p_id: f.id, p_available: available, p_note: note });
    if (error) throw error;
    toast.success(available ? `${f.full_name} is available again` : `${f.full_name} marked unavailable${data ? ` — ${data} student${data === 1 ? '' : 's'} need reassignment` : ''}`);
    await refresh();
  };
  const toggle = async (f: FacultyRec) => {
    if (f.is_available) { setAway(f); return; }
    try { await setAvail(f, true, null); } catch (e) { toast.error(friendlyError(e)); }
  };
  const remove = async (f: FacultyRec) => {
    const n = count.get(f.id) ?? 0;
    const ok = await confirm({ title: 'Remove this faculty record?', danger: true, confirmLabel: 'Remove',
      message: n > 0 ? `${f.full_name} has ${n} student${n === 1 ? '' : 's'}. The record is archived (hidden from the student dropdown) so their history is kept; reassign those students afterwards.`
        : `${f.full_name} has no students. The record is removed from the student dropdown.` });
    if (!ok) return;
    try { const { data, error } = await supabase.rpc('admin_remove_faculty', { p_id: f.id }); if (error) throw error; toast.success(data === 'archived' ? 'Archived — history kept' : 'Faculty record deleted'); await refresh(); } catch (e) { toast.error(friendlyError(e)); }
  };

  const deptCount = (c: string) => live.filter((f) => f.department_code === c).length;
  return (
    <div className="page">
      <div className="page-head"><div><h2>Faculty</h2><p>{live.length} faculty members across {depts.data?.length ?? 5} departments. Students pick their mentor from this list.</p></div>
        <Button icon={<Plus />} onClick={() => setEditing('new')}>Add faculty</Button></div>

      {attention.length > 0 && (
        <Alert kind="warn"><div className="spread" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <span><b>{attention.length} faculty record{attention.length === 1 ? ' needs' : 's need'} attention.</b> {attention.map((f) => f.full_name).slice(0, 3).join(', ')}{attention.length > 3 ? ` and ${attention.length - 3} more` : ''} {attention.length === 1 ? 'is' : 'are'} unavailable but still {attention.length === 1 ? 'has' : 'have'} students. Reassign them from the Students page.</span>
          <Button size="xs" variant="soft" onClick={() => reset(setOnly)('attention')}>Show</Button></div></Alert>
      )}

      <Chips value={dept} onChange={reset(setDept)} options={[{ value: 'all', label: 'All', count: live.length }, ...(depts.data ?? []).map((d) => ({ value: d.code, label: d.code, count: deptCount(d.code) }))]} />
      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={term} onChange={(e) => reset(setTerm)(e.target.value)} placeholder="Search name, designation, e-mail" aria-label="Search faculty" /></label>
        <select className="select" value={only} onChange={(e) => reset(setOnly)(e.target.value as typeof only)} aria-label="Show"><option value="all">All faculty</option><option value="unavailable">Unavailable only</option><option value="attention">Needs reassignment</option></select>
        <label className="row small muted" style={{ gap: 8 }}><Switch checked={showArchived} onChange={reset(setShowArchived)} label="Show archived" /> Show archived</label>
      </div>

      {fac.isLoading ? <SkeletonList n={6} /> : fac.error ? <ErrorState error={fac.error} onRetry={() => fac.refetch()} /> : rows.length === 0 ? (
        <div className="card"><EmptyState kind="search" title="No faculty found" text="Adjust the department, filter or search term." /></div>
      ) : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Faculty</th><th>Dept.</th><th>Mentor login</th><th className="num">Students</th><th>Available</th><th /></tr></thead><tbody>
          {shown.map((f) => { const n = count.get(f.id) ?? 0; const m = f.profile_id ? mentorOf.get(f.profile_id) : null; return (
            <tr key={f.id} style={f.is_archived ? { opacity: .6 } : undefined}>
              <td><b>{f.full_name}</b>{f.is_archived && <> <Badge tone="b-mute">Archived</Badge></>}<div className="xs muted">{[f.designation, f.email].filter(Boolean).join(' · ') || '—'}</div></td>
              <td><span className="tag">{f.department_code}</span></td>
              <td>{f.profile_id ? <Badge tone="b-ok" plain>Linked{m ? ` · ${m.full_name}` : ''}</Badge> : <span className="xs faint">Not linked</span>}</td>
              <td className="num">{n > 0 ? <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>{needs(f) && <AlertTriangle size={14} style={{ color: 'var(--warn)' }} aria-label="Needs reassignment" />}{n}</span> : <span className="faint">0</span>}</td>
              <td>{f.is_archived ? <span className="faint">—</span> : <div className="row" style={{ gap: 8 }}><Switch checked={f.is_available} onChange={() => toggle(f)} label={`${f.full_name} available`} />{!f.is_available && <span className="xs muted">{f.availability_note || 'Unavailable'}</span>}</div>}</td>
              <td className="num"><div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                {!f.is_archived && <Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => setEditing(f)} aria-label={`Edit ${f.full_name}`} />}
                {!f.is_archived && <Button size="xs" variant="ghost" icon={<Link2 />} onClick={() => setLinking(f)} aria-label={`Link mentor login for ${f.full_name}`} />}
                {!f.is_archived && <Button size="xs" variant="ghost" icon={<Trash2 />} onClick={() => remove(f)} aria-label={`Remove ${f.full_name}`} />}
              </div></td></tr>); })}
        </tbody></table></div>
      )}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="faculty" />

      {editing && <EditFaculty f={editing === 'new' ? null : editing} defaultDept={dept === 'all' ? '' : dept} onClose={() => setEditing(null)} onSaved={refresh} />}
      {linking && <LinkMentor f={linking} taken={new Set(all.filter((x) => x.profile_id && x.id !== linking.id).map((x) => x.profile_id as string))} onClose={() => setLinking(null)} onSaved={refresh} />}
      {away && <AwayModal f={away} students={count.get(away.id) ?? 0} onClose={() => setAway(null)} onSubmit={async (note) => { await setAvail(away, false, note); setAway(null); }} />}
    </div>
  );
}

function EditFaculty({ f, defaultDept, onClose, onSaved }: { f: FacultyRec | null; defaultDept: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const toast = useToast(); const depts = useDepartments(); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [v, setV] = useState({ name: f?.full_name ?? '', dept: f?.department_code ?? defaultDept, designation: f?.designation ?? '', email: f?.email ?? '' });
  const save = async () => {
    if (v.name.trim().length < 2) return setErr('Enter the faculty member’s name.');
    if (!v.dept) return setErr('Choose a department.');
    setErr(null); setBusy(true);
    try {
      const r = f ? await supabase.rpc('admin_update_faculty', { p_id: f.id, p_name: v.name, p_department: v.dept, p_designation: v.designation, p_email: v.email })
        : await supabase.rpc('admin_add_faculty', { p_name: v.name, p_department: v.dept, p_designation: v.designation, p_email: v.email });
      if (r.error) throw r.error;
      toast.success(f ? 'Faculty updated' : 'Faculty added'); await onSaved(); onClose();
    } catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); }
  };
  const moved = f && v.dept !== f.department_code;
  return (
    <Modal size="sm" title={f ? 'Edit faculty' : 'Add faculty'} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{f ? 'Save' : 'Add'}</Button></>}>
      <div className="stack-sm">
        <TextField label="Full name" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Prof. Firstname Lastname" />
        <SelectField label="Department" required value={v.dept} onChange={(e) => setV({ ...v, dept: e.target.value })}><option value="">Choose a department…</option>{(depts.data ?? []).map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}</SelectField>
        <TextField label="Designation (optional)" value={v.designation} onChange={(e) => setV({ ...v, designation: e.target.value })} placeholder="e.g. Assistant Professor" />
        <TextField label="Official e-mail (optional)" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} hint="When this matches an approved mentor account, the two are linked automatically." />
        {moved && <Alert kind="warn">Moving this faculty member to another department doesn’t change students already assigned to them; their history is preserved.</Alert>}
        {err && <div className="small" style={{ color: 'var(--bad)' }}>{err}</div>}
      </div>
    </Modal>
  );
}

function AwayModal({ f, students, onClose, onSubmit }: { f: FacultyRec; students: number; onClose: () => void; onSubmit: (note: string | null) => Promise<void> }) {
  const toast = useToast(); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await onSubmit(note.trim() || null); } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); } };
  return (
    <Modal size="sm" title="Mark as unavailable" subtitle={f.full_name} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" icon={<UserX />} loading={busy} onClick={go}>Mark unavailable</Button></>}>
      <div className="stack-sm">
        <p className="small muted">Students can no longer choose {f.full_name} for new registrations. {students > 0 ? `${students} current student${students === 1 ? '' : 's'} keep their history, but you should reassign them.` : 'No students are assigned to them right now.'}</p>
        <TextField label="Reason (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. On long leave" maxLength={120} />
      </div>
    </Modal>
  );
}

function LinkMentor({ f, taken, onClose, onSaved }: { f: FacultyRec; taken: Set<string>; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const toast = useToast(); const mentors = useMentorProfiles(); const [sel, setSel] = useState(f.profile_id ?? ''); const [busy, setBusy] = useState(false);
  const options = (mentors.data ?? []).filter((m) => m.approval_status === 'approved' && m.is_active && (!taken.has(m.id) || m.id === f.profile_id));
  const go = async (profile: string | null) => {
    setBusy(true);
    try { const { error } = await supabase.rpc('admin_link_faculty', { p_faculty: f.id, p_profile: profile }); if (error) throw error; toast.success(profile ? 'Mentor login linked — their students are now visible to them' : 'Mentor login unlinked'); await onSaved(); onClose(); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <Modal size="sm" title="Link mentor login" subtitle={f.full_name} onClose={onClose}
      footer={<>{f.profile_id && <Button variant="ghost" loading={busy} onClick={() => go(null)}>Unlink</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!sel || sel === f.profile_id} onClick={() => go(sel)}>Link</Button></>}>
      <div className="stack-sm">
        <p className="small muted">Mentors normally link themselves when they first sign in. Use this only to correct a wrong link: it attaches the mentor account that belongs to {f.full_name}.</p>
        {mentors.isLoading ? <SkeletonList n={1} /> : options.length === 0 ? <Alert kind="info">No unlinked approved mentor accounts. A faculty member must register as a mentor first; they can also pick their own name on first sign-in.</Alert> : (
          <SelectField label="Approved mentor account" value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Choose a mentor…</option>{options.map((m) => <option key={m.id} value={m.id}>{m.full_name} — {m.email}</option>)}</SelectField>)}
      </div>
    </Modal>
  );
}
