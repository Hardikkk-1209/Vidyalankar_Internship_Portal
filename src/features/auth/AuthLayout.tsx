import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LogoMark } from '@/components/ui/Illustrations';

/** One clean centred card, with the official logo on top. */
export function AuthLayout({ children }: { role?: 'student' | 'mentor' | 'admin'; children: ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo"><LogoMark size={64} /></div>
        {children}
      </div>
    </div>
  );
}

export function RoleLinks({ current }: { current: 'student' | 'mentor' | 'admin' }) {
  return (
    <div className="role-links">
      <span>Not {current === 'admin' ? 'an' : 'a'} {current}?</span>
      {current !== 'student' && <Link to="/login">Student login</Link>}
      {current !== 'mentor' && <Link to="/mentor/login">Mentor login</Link>}
      {current !== 'admin' && <Link to="/admin/login">Admin login</Link>}
    </div>
  );
}
