import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { homeFor, passwordIssue, registerWithPassword } from '@/lib/auth';
import { MENTOR_DOMAINS, STUDENT_DOMAIN } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Alert, TextField } from '@/components/ui/primitives';
import { AuthLayout, RoleLinks } from './AuthLayout';

export default function Register({ role }: { role: 'student' | 'mentor' }) {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', email: '', department: '', facultyId: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  useEffect(() => { if (profile) nav(homeFor(profile.role), { replace: true }); }, [profile, nav]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    const v: Record<string, string> = {};
    if (f.fullName.trim().length < 2) v.fullName = 'Enter your full name.';
    const pw = passwordIssue(f.password); if (pw) v.password = pw;
    if (f.password !== f.confirm) v.confirm = 'Passwords do not match.';
    setErrs(v); if (Object.keys(v).length) return;
    setBusy(true);
    try {
      await registerWithPassword({ email: f.email, password: f.password, role, fullName: f.fullName, department: f.department, facultyId: f.facultyId });
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  return (
    <AuthLayout role={role}>
      <div>
        <h1>{role === 'student' ? 'Create your student account' : 'Mentor registration'}</h1>
        <p className="muted" style={{ marginTop: 6 }}>{role === 'student' ? `Use your official @${STUDENT_DOMAIN} email and choose a password.` : 'Register with your official college email and choose a password. You’ll pick your name from the faculty list next.'}</p>
      </div>
      <form onSubmit={submit} className="stack" noValidate>
        <TextField label="Full name" required autoComplete="name" placeholder="e.g. Hardik Patil" value={f.fullName} onChange={set('fullName')} error={errs.fullName} />
        <TextField label={role === 'student' ? 'College email' : 'Official email'} type="email" required autoComplete="email" value={f.email} onChange={set('email')}
          placeholder={role === 'student' ? `firstname.lastname24@${STUDENT_DOMAIN}` : `name@${MENTOR_DOMAINS[0]}`} />
        <div className="form-grid">
          <TextField label="Password" type="password" required autoComplete="new-password" value={f.password} onChange={set('password')} error={errs.password} hint="At least 8 characters with a letter and a number." />
          <TextField label="Confirm password" type="password" required autoComplete="new-password" value={f.confirm} onChange={set('confirm')} error={errs.confirm} />
        </div>
        {err && <Alert kind="bad">{err}</Alert>}
        <div className="auth-actions">
          <Button type="button" variant="ghost" onClick={() => nav(role === 'student' ? '/login' : '/mentor/login')}>Cancel</Button>
          <Button type="submit" loading={busy}>Create account</Button>
        </div>
        <p className="muted small">Already registered? <Link to={role === 'student' ? '/login' : '/mentor/login'} className="link-btn">Log in</Link></p>
      </form>
      <RoleLinks current={role} />
    </AuthLayout>
  );
}
