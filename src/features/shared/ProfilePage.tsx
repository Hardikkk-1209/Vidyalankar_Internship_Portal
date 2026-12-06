import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Save } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { friendlyError, supabase } from '@/lib/supabase';
import { useDepartments } from '@/features/student/data';
import { FacultyClaimForm, FacultyProfileSummary, useMyFaculty } from '@/features/mentor/FacultyProfile';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Avatar, Badge, SelectField, TextField } from '@/components/ui/primitives';

export default function ProfilePage() {
  const { profile, refreshProfile } = useAuth(); const toast = useToast();
  const p = profile!; const depts = useDepartments();
  const [f, setF] = useState({ full_name: p.full_name, branch: p.branch ?? '', roll_number: p.roll_number ?? '', phone: p.phone ?? '', department: p.department ?? '', faculty_id: p.faculty_id ?? '' });
  const [switching, setSwitching] = useState(false); const mine = useMyFaculty();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    if (f.full_name.trim().length < 2) return setErr('Please enter your full name.');
    setBusy(true);
    try {
      const patch: Record<string, string | null> = { full_name: f.full_name.trim(), phone: f.phone.trim() || null };
      if (p.role === 'student') Object.assign(patch, { branch: f.branch.trim() || null, roll_number: f.roll_number.trim() || null });
      if (p.role === 'mentor') Object.assign(patch, { department: f.department.trim() || null, faculty_id: f.faculty_id.trim() || null });
      const { error } = await supabase.from('profiles').update(patch).eq('id', p.id); if (error) throw error;
      await refreshProfile(); toast.success('Profile updated');
    } catch (x) { setErr(friendlyError(x)); } finally { setBusy(false); }
  };

  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <div className="page-head"><div><h2>My profile</h2><p>Keep your details accurate — they appear on reports and in your portfolio.</p></div></div>
      <div className="card">
        <div className="row" style={{ marginBottom: 22, flexWrap: 'wrap' }}>
          <Avatar name={p.full_name} id={p.id} size="lg" />
          <div><h3>{p.full_name}</h3><div className="muted small">{p.email}</div><div style={{ marginTop: 6 }}><Badge tone="b-brand" plain>{p.role}</Badge></div></div>
        </div>
        <form onSubmit={save} className="stack" noValidate>
          <div className="form-grid">
            <TextField label="Full name" placeholder="e.g. Hardik Patil" value={f.full_name} onChange={set('full_name')} required />
            <TextField label="Email" value={p.email} disabled hint="Your sign-in email can’t be changed." />
            {p.role === 'student' && <>
              <SelectField label="Department" value={f.branch} onChange={(e) => setF((s) => ({ ...s, branch: e.target.value }))}><option value="">Choose…</option>{(depts.data ?? []).map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}</SelectField>
              <TextField label="Roll number" value={f.roll_number} onChange={set('roll_number')} hint="Stored as text so leading zeros are kept." />
            </>}
            {p.role === 'mentor' && <div className="field span-2"><span className="label">Faculty profile</span>
              <div className="spread card soft tight"><b><FacultyProfileSummary /></b><Button type="button" size="sm" variant="soft" onClick={() => setSwitching(true)}>Change</Button></div>
              <span className="hint">Students who choose this faculty member appear on your dashboard.</span></div>}
            <TextField label="Phone (optional)" value={f.phone} onChange={set('phone')} inputMode="tel" />
          </div>
          {err && <div className="err small" style={{ color: 'var(--bad)' }}>{err}</div>}
          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            {p.role === 'student' && <Link to="/student/internship" className="btn btn-ghost">Edit internship details</Link>}
            <Button type="submit" icon={<Save />} loading={busy}>Save changes</Button>
          </div>
        </form>
      </div>
      {switching && <Modal size="sm" title="Change faculty profile" subtitle="Your current students move back to waiting until their mentor’s profile is linked." onClose={() => setSwitching(false)}>
        <FacultyClaimForm current={mine.data} onDone={() => setSwitching(false)} onCancel={() => setSwitching(false)} />
      </Modal>}
    </div>
  );
}
