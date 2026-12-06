import { useState } from 'react';
import { KeyRound, LogOut, Mail, Moon, Palette, Sun } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/components/ui/Confirm';
import { passwordIssue, setNewPassword } from '@/lib/auth';
import { friendlyError, supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Switch, TextField } from '@/components/ui/primitives';

export default function SettingsPage({ embedded }: { embedded?: boolean } = {}) {
  const { profile, refreshProfile, signOut } = useAuth();
  const { theme, set } = useTheme(); const toast = useToast(); const confirm = useConfirm();
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);

  const changePw = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    const i = passwordIssue(pw); if (i) return setErr(i);
    if (pw !== pw2) return setErr('Passwords do not match.');
    setBusy(true);
    try { await setNewPassword(pw); setPw(''); setPw2(''); toast.success('Password saved'); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const togglePref = async (on: boolean) => {
    const { error } = await supabase.from('profiles').update({ notification_prefs: { ...profile!.notification_prefs, email_reminders: on } }).eq('id', profile!.id);
    if (error) return toast.error(friendlyError(error));
    await refreshProfile(); toast.success('Preference saved');
  };

  return (
    <div className={embedded ? 'stack' : 'page'} style={embedded ? undefined : { maxWidth: 780 }}>
      {!embedded && <div className="page-head"><div><h2>Settings</h2><p>Appearance, security and notifications.</p></div></div>}

      <div className="card"><div className="card-head"><h3 className="row" style={{ gap: 8 }}><Palette size={18} /> Appearance</h3></div>
        <div className="row-wrap">
          <button className={`chip ${theme === 'light' ? 'on' : ''}`} onClick={() => set('light')}><Sun size={15} /> Light</button>
          <button className={`chip ${theme === 'dark' ? 'on' : ''}`} onClick={() => set('dark')}><Moon size={15} /> Dark</button>
        </div>
        <p className="muted small" style={{ marginTop: 10 }}>Your choice is remembered on this device. You can also toggle it from the top bar.</p>
      </div>

      <div className="card"><div className="card-head"><h3 className="row" style={{ gap: 8 }}><KeyRound size={18} /> Password</h3></div>
        <p className="muted small" style={{ marginBottom: 14 }}>{`Signed in as ${profile?.email}. Set a password to log in without waiting for an email code, or change your existing one.`}</p>
        <form onSubmit={changePw} className="stack" noValidate>
          <div className="form-grid">
            <TextField label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="At least 8 characters with a letter and a number." />
            <TextField label="Confirm new password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </div>
          {err && <div className="small" style={{ color: 'var(--bad)' }}>{err}</div>}
          <div><Button type="submit" loading={busy} disabled={!pw}>Save password</Button></div>
        </form>
      </div>

      <div className="card"><div className="card-head"><h3 className="row" style={{ gap: 8 }}><Mail size={18} /> Notifications</h3></div>
        <div className="spread"><div><b>Email reminders</b><p className="muted small">Get an email nudge to post your weekly update. In-app notifications are always on. Email delivery starts once the college enables it — your choice is saved now.</p></div>
          <Switch checked={!!profile?.notification_prefs.email_reminders} onChange={togglePref} label="Email reminders" /></div>
      </div>

      <div className="card"><div className="card-head"><h3 className="row" style={{ gap: 8 }}><LogOut size={18} /> Session</h3></div>
        <div className="row-wrap">
          <Button variant="soft" icon={<LogOut />} onClick={() => signOut()}>Log out</Button>
          <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Log out everywhere?', message: 'You’ll be signed out on every device, including this one.', confirmLabel: 'Log out everywhere', danger: true })) { await supabase.auth.signOut({ scope: 'global' }); } }}>Log out on all devices</Button>
        </div>
      </div>
    </div>
  );
}
