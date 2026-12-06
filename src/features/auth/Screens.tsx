import { Link } from 'react-router-dom';
import { Clock, LogOut, ShieldAlert, Settings2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { LogoMark } from '@/components/ui/Illustrations';
import { Skeleton } from '@/components/ui/primitives';

export function Splash() {
  return (
    <div className="center-screen"><div className="stack" style={{ width: 280, alignItems: 'center' }}><LogoMark size={56} /><Skeleton h={12} w={200} /><Skeleton h={12} w={140} /></div></div>
  );
}

export function SetupScreen() {
  return (
    <div className="center-screen">
      <div className="center-card" style={{ maxWidth: 640, textAlign: 'left', alignItems: 'stretch' }}>
        <div className="row"><span className="notif-ico" style={{ width: 48, height: 48, borderRadius: 16 }}><Settings2 /></span><h2>Connect Supabase to get started</h2></div>
        <p className="muted">This app needs a Supabase project for sign-in, the database and file storage. The connection details aren’t configured yet.</p>
        <ol className="muted" style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <li>Create a project at supabase.com and run the SQL files in <b>supabase/migrations</b> (see README).</li>
          <li>Copy <b>.env.example</b> to <b>.env.local</b> and fill in the two values below from <i>Project Settings → API</i>.</li>
          <li>Restart the dev server.</li>
        </ol>
        <div className="code">{'VITE_SUPABASE_URL=https://<your-project>.supabase.co\nVITE_SUPABASE_ANON_KEY=<your anon public key>'}</div>
        <p className="small faint">Only the <b>anon</b> key goes here. Never put the service-role key in the frontend.</p>
      </div>
    </div>
  );
}

export function DisabledScreen() {
  const { signOut } = useAuth();
  return (
    <div className="center-screen"><div className="center-card">
      <span className="notif-ico" style={{ width: 56, height: 56, borderRadius: 18, background: 'var(--bad-soft)', color: 'var(--bad-ink)' }}><ShieldAlert /></span>
      <h2>Your account is disabled</h2>
      <p className="muted">An administrator has turned off this account. If you think this is a mistake, please contact the internship cell.</p>
      <Button variant="soft" icon={<LogOut />} onClick={() => signOut()}>Log out</Button>
    </div></div>
  );
}

export function NotFound() {
  return (
    <div className="center-screen"><div className="center-card">
      <LogoMark size={56} /><h2>Page not found</h2><p className="muted">The page you’re looking for doesn’t exist or you don’t have access to it.</p>
      <Link to="/" className="btn btn-primary">Go to my dashboard</Link>
    </div></div>
  );
}

export function ProfileMissing() {
  const { signOut, refreshProfile } = useAuth();
  return (
    <div className="center-screen"><div className="center-card">
      <h2>We couldn’t load your profile</h2>
      <p className="muted">Your sign-in worked, but your profile record wasn’t found. This usually fixes itself in a moment.</p>
      <div className="row-wrap" style={{ justifyContent: 'center' }}><Button onClick={() => refreshProfile()}>Try again</Button><Button variant="ghost" onClick={() => signOut()}>Log out</Button></div>
    </div></div>
  );
}
