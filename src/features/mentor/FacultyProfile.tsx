import { useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GraduationCap, LogOut } from 'lucide-react';
import { friendlyError, q, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Combobox } from '@/components/ui/Combobox';
import { Alert, SelectField, Skeleton } from '@/components/ui/primitives';
import { useDepartments } from '../student/data';
import { Splash } from '../auth/Screens';

export interface MyFaculty { id: string; full_name: string; department_code: string; designation: string | null }

/** The faculty record this mentor login is linked to (null until they pick themselves). */
export const useMyFaculty = () => useQuery({
  queryKey: ['my-faculty'],
  queryFn: async () => ((await q(supabase.rpc('my_faculty_record'))) as MyFaculty[])[0] ?? null,
});

/** Department → "that's me" picker. Claiming links the login to the faculty record, so students who chose this faculty member appear automatically. */
export function FacultyClaimForm({ current, onDone, onCancel }: { current?: MyFaculty | null; onDone: () => void; onCancel?: () => void }) {
  const depts = useDepartments(); const toast = useToast(); const qc = useQueryClient();
  const free = useQuery({ queryKey: ['claimable-faculty'], staleTime: 0, queryFn: async () => (await q(supabase.rpc('claimable_faculty'))) as MyFaculty[] });
  const [dept, setDept] = useState(current?.department_code ?? ''); const [pick, setPick] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const options = useMemo(() => (free.data ?? []).filter((f) => f.department_code === dept).map((f) => ({ value: f.id, label: f.full_name, hint: f.designation ?? undefined })), [free.data, dept]);

  const go = async () => {
    setErr(null); setBusy(true);
    try {
      const { error } = await supabase.rpc('claim_my_faculty', { p_faculty: pick }); if (error) throw error;
      await Promise.all(['my-faculty', 'claimable-faculty', 'my-students', 'notifications'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success('Faculty profile linked'); onDone();
    } catch (e) { setErr(friendlyError(e)); await free.refetch(); } finally { setBusy(false); }
  };

  return (
    <div className="stack">
      <SelectField label="Your department" value={dept} onChange={(e) => { setDept(e.target.value); setPick(''); }}>
        <option value="">Choose your department…</option>{(depts.data ?? []).map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
      </SelectField>
      <Combobox label="Your name" value={pick} onChange={setPick} loading={free.isLoading} disabled={!dept}
        placeholder={dept ? 'Find your name…' : 'Select your department first'} searchPlaceholder="Search by name…"
        emptyText="Your name isn’t listed, or it’s already linked to another account." options={options} />
      {err && <Alert kind="bad">{err}</Alert>}
      <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
        <Button loading={busy} disabled={!pick} onClick={go}>{current ? 'Switch to this profile' : 'Continue'}</Button>
      </div>
    </div>
  );
}

/** Mentors must be linked to a faculty record before they get a dashboard; this is a one-time step. */
export function MentorGate({ children }: { children: ReactNode }) {
  const mine = useMyFaculty(); const { signOut, profile } = useAuth();
  if (mine.isLoading) return <Splash />;
  if (mine.data) return <>{children}</>;
  return (
    <div className="center-screen"><div className="center-card" style={{ maxWidth: 480, textAlign: 'left', alignItems: 'stretch' }}>
      <span className="notif-ico" style={{ width: 52, height: 52, borderRadius: 16 }}><GraduationCap /></span>
      <div><h2>Welcome{profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}</h2>
        <p className="muted" style={{ marginTop: 6 }}>One quick step: tell us who you are on the faculty list. Students who choose you as their mentor will then appear on your dashboard automatically.</p></div>
      {mine.error ? <Alert kind="bad">{friendlyError(mine.error)}</Alert> : <FacultyClaimForm onDone={() => void mine.refetch()} />}
      <div><Button variant="ghost" size="sm" icon={<LogOut />} onClick={() => signOut()}>Log out</Button></div>
    </div></div>
  );
}

export function FacultyProfileSummary() {
  const mine = useMyFaculty();
  return mine.isLoading ? <Skeleton h={20} w={180} /> : <>{mine.data ? `${mine.data.full_name} · ${mine.data.department_code}` : 'Not linked yet'}</>;
}
