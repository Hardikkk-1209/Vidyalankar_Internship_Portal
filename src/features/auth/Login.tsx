import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { homeFor, loginWithPassword } from '@/lib/auth';
import { STUDENT_DOMAIN } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { TextField, Alert } from '@/components/ui/primitives';
import type { Role } from '@/lib/types';
import { AuthLayout, RoleLinks } from './AuthLayout';

const TITLES: Record<Role, { h: string; p: string }> = {
  student: { h: 'Login', p: 'Enter your credentials to access your account.' },
  mentor: { h: 'Mentor login', p: 'Enter your credentials to access your account.' },
  admin: { h: 'Administrator login', p: 'Administrators only. Enter your credentials to access your account.' },
};

export default function Login({ role }: { role: Role }) {
  const { profile, session, loading, signOut } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // On the admin / mentor login pages, never silently land in a different role's dashboard.
  const mismatch = !!profile && role !== 'student' && profile.role !== role;
  useEffect(() => { if (profile && !mismatch) nav(homeFor(profile.role), { replace: true }); }, [profile, mismatch, nav]);
  if (session && !loading && profile && !mismatch) return <Navigate to={homeFor(profile.role)} replace />;
  if (mismatch && profile) {
    return (
      <AuthLayout role={role}>
        <div><h1>This isn’t {role === 'admin' ? 'an administrator' : 'a mentor'} account</h1>
          <p className="muted" style={{ marginTop: 6 }}><b>{profile.email}</b> is registered as a <b>{profile.role}</b>.</p></div>
        <Alert kind="warn">{role === 'admin'
          ? 'A user created in the Supabase dashboard becomes an administrator only if its e-mail was allow-listed first. Ask the project owner to run the promotion step, then sign in again.'
          : 'Mentor accounts are created through mentor registration.'}</Alert>
        <div className="row-wrap"><Button onClick={() => nav(homeFor(profile.role), { replace: true })}>Continue as {profile.role}</Button><Button variant="ghost" onClick={() => void signOut()}>Sign out</Button></div>
      </AuthLayout>
    );
  }

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await loginWithPassword(email, password);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  const t = TITLES[role];
  const registerTo = role === 'student' ? '/register' : role === 'mentor' ? '/mentor/register' : null;
  return (
    <AuthLayout role={role}>
      <div><h1>{t.h}</h1><p className="muted" style={{ marginTop: 4 }}>{t.p}</p></div>
      <form onSubmit={submitEmail} className="stack">
        <TextField label="College email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder={role === 'student' ? `firstname.lastname24@${STUDENT_DOMAIN}` : role === 'mentor' ? `name@${STUDENT_DOMAIN}` : 'admin@college.edu'} />
        <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {err && <Alert kind="bad">{err}</Alert>}
        <div className="auth-actions">
          <Button type="button" variant="ghost" onClick={() => { setEmail(''); setPassword(''); setErr(null); }}>Cancel</Button>
          <Button type="submit" loading={busy}>Login</Button>
        </div>
        {registerTo && <p className="muted small">New here? <Link to={registerTo} className="link-btn">Create an account</Link></p>}
      </form>
      <RoleLinks current={role} />
    </AuthLayout>
  );
}
