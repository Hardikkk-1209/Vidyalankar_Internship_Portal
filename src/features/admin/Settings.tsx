import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldPlus, ShieldX } from 'lucide-react';
import { fetchAll, friendlyError, q, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/components/ui/Confirm';
import { Button } from '@/components/ui/Button';
import { Alert, Avatar, Badge, Skeleton, Switch, TextField } from '@/components/ui/primitives';
import { ErrorState } from '@/components/ui/EmptyState';
import type { Profile } from '@/lib/types';
import SettingsPage from '../shared/SettingsPage';

const KEYS = ['student_email_domain', 'mentor_email_domains', 'allow_public_portfolios', 'reminder_days_before_deadline', 'admin_email_allowlist'] as const;
type Settings = Record<(typeof KEYS)[number], unknown>;

export default function Settings() {
  const { profile } = useAuth(); const toast = useToast(); const qc = useQueryClient(); const confirm = useConfirm();
  const s = useQuery({ queryKey: ['admin-settings'], queryFn: async () => { const rows = (await q(supabase.from('app_settings').select('key, value'))) as { key: string; value: unknown }[]; return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Settings; } });
  const admins = useQuery({ queryKey: ['admin-admins'], queryFn: () => fetchAll<Profile>((a, b) => supabase.from('profiles').select('*').eq('role', 'admin').order('created_at').range(a, b)) });
  const [studentDomain, setStudentDomain] = useState(''); const [mentorDomains, setMentorDomains] = useState(''); const [busy, setBusy] = useState<string | null>(null); const [newAdmin, setNewAdmin] = useState('');
  useEffect(() => { if (!s.data) return; setStudentDomain(String(s.data.student_email_domain ?? '')); setMentorDomains(((s.data.mentor_email_domains as string[]) ?? []).join(', ')); }, [s.data]);

  const save = async (key: string, value: unknown, msg: string) => {
    setBusy(key);
    try { const { error } = await supabase.rpc('admin_update_setting', { p_key: key, p_value: value }); if (error) throw error; toast.success(msg); await qc.invalidateQueries({ queryKey: ['admin-settings'] }); await qc.invalidateQueries({ queryKey: ['admin-audit'] }); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  };
  const dom = (v: string) => v.trim().toLowerCase().replace(/^@/, '');
  const saveDomains = () => {
    const sd = dom(studentDomain); const md = mentorDomains.split(/[,\s]+/).map(dom).filter(Boolean);
    const ok = (d: string) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d);
    if (!ok(sd) || !md.length || !md.every(ok)) return toast.error('Enter valid domains such as vit.edu.in (mentor domains can be comma-separated).');
    void (async () => { await save('student_email_domain', sd, 'Student domain saved'); await save('mentor_email_domains', md, 'Mentor domains saved'); })();
  };
  const authorize = async () => {
    setBusy('admin');
    try { const { data, error } = await supabase.rpc('admin_authorize_admin', { p_email: newAdmin }); if (error) throw error; toast.success(data === 'promoted' ? 'Existing user promoted to administrator' : 'E-mail authorised. They become an administrator when they register with it.'); setNewAdmin(''); await Promise.all([qc.invalidateQueries({ queryKey: ['admin-admins'] }), qc.invalidateQueries({ queryKey: ['admin-settings'] })]); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  };
  const revoke = async (p: Profile) => {
    if (!await confirm({ title: 'Remove administrator?', danger: true, confirmLabel: 'Remove', message: `${p.full_name || p.email} will lose all admin access and become a student account.` })) return;
    try { const { error } = await supabase.rpc('admin_revoke_admin', { p_user: p.id }); if (error) throw error; toast.success('Administrator removed'); await qc.invalidateQueries({ queryKey: ['admin-admins'] }); } catch (e) { toast.error(friendlyError(e)); }
  };
  const pending = ((s.data?.admin_email_allowlist as string[]) ?? []).filter((e) => !(admins.data ?? []).some((a) => a.email === e));

  return (
    <div className="page">
      <div className="page-head"><div><h2>Settings</h2><p>College-wide configuration and administrator access.</p></div></div>
      {s.isLoading ? <Skeleton h={260} r={20} /> : s.error ? <ErrorState error={s.error} onRetry={() => s.refetch()} /> : (
        <div className="grid cols-2" style={{ alignItems: 'start' }}>
          <div className="card"><div className="card-head"><h3>Registration domains</h3></div><div className="stack-sm">
            <Alert kind="warn">Changes apply to new sign-ups only. Existing accounts keep access.</Alert>
            <TextField label="Student e-mail domain" value={studentDomain} onChange={(e) => setStudentDomain(e.target.value)} hint="Only addresses at this domain can register as students." />
            <TextField label="Mentor e-mail domains" value={mentorDomains} onChange={(e) => setMentorDomains(e.target.value)} hint="Comma-separated. Faculty must register with one of these." />
            <div><Button loading={busy === 'student_email_domain' || busy === 'mentor_email_domains'} onClick={saveDomains}>Save domains</Button></div></div></div>
          <div className="card"><div className="card-head"><h3>Portfolios</h3></div><div className="stack">
            <div className="spread"><div><b>Allow public portfolio links</b><div className="small muted">Students can then choose to share a read-only portfolio link. Turning this off disables every existing link.</div></div>
              <Switch label="Allow public portfolios" checked={s.data?.allow_public_portfolios === true} disabled={busy === 'allow_public_portfolios'} onChange={(v) => save('allow_public_portfolios', v, v ? 'Public portfolios enabled' : 'Public portfolios disabled')} /></div>
            </div></div>
          <div className="card" style={{ gridColumn: '1 / -1' }}><div className="card-head"><h3>Administrators</h3></div>
            <p className="small muted" style={{ marginBottom: 14 }}>Administrators can’t register publicly. Authorise a college e-mail here: an existing account is promoted immediately, otherwise the address is allow-listed and becomes an administrator when that person registers.</p>
            <div className="row" style={{ alignItems: 'flex-end', marginBottom: 18, flexWrap: 'wrap' }}><div className="grow" style={{ minWidth: 240 }}><TextField label="E-mail address" type="email" value={newAdmin} onChange={(e) => setNewAdmin(e.target.value)} /></div><Button icon={<ShieldPlus />} loading={busy === 'admin'} disabled={!newAdmin.includes('@')} onClick={authorize}>Authorise</Button></div>
            <div className="stack-sm">{(admins.data ?? []).map((a) => (
              <div key={a.id} className="list-row"><Avatar name={a.full_name || a.email} id={a.id} size="sm" /><div className="grow"><b>{a.full_name || a.email}</b><div className="xs muted">{a.email}</div></div>
                {a.id === profile?.id ? <Badge tone="b-brand">You</Badge> : <Button size="xs" variant="ghost" icon={<ShieldX />} onClick={() => revoke(a)}>Remove</Button>}</div>))}
              {pending.map((e) => <div key={e} className="list-row"><div className="grow"><b>{e}</b><div className="xs muted">Authorised — hasn’t registered yet</div></div><Badge tone="b-warn">Pending</Badge></div>)}</div></div>
        </div>
      )}
      <div><h3 style={{ marginBottom: 14 }}>My account</h3><SettingsPage embedded /></div>
    </div>
  );
}
