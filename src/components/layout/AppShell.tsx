import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronsLeft, ChevronsRight, LogOut, Menu, Moon, Sun, UserCircle2, Settings } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { supabase } from '@/lib/supabase';
import { useOutside, useStoredState } from '@/lib/hooks';
import { cx } from '@/lib/utils';
import type { Role } from '@/lib/types';
import { LogoMark } from '../ui/Illustrations';
import { Avatar } from '../ui/primitives';
import { NAV } from './nav';
import { GlobalSearch } from './GlobalSearch';
import { NotificationBell } from './NotificationBell';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const count = async (table: string, f: (q: any) => any) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await f((supabase as any).from(table).select('id', { count: 'exact', head: true }));
  return (res?.count as number | null) ?? 0;
};

/** Small numbers shown on sidebar items (things that need the user's attention). */
function useBadges(role: Role) {
  return useQuery({
    queryKey: ['nav-badges', role],
    refetchInterval: 60_000,
    queryFn: async () => {
      const b: Record<string, number> = {};
      if (role === 'student') b.revision = await count('weekly_updates', (q) => q.eq('status', 'needs_revision'));
      if (role === 'mentor') {
        b.pending = await count('weekly_updates', (q) => q.eq('status', 'pending_review'));
        b.certs = await count('achievements', (q) => q.eq('verification_status', 'pending'));
      }
      return b;
    },
  });
}

function ProfileMenu() {
  const { profile, signOut } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false), open);
  if (!profile) return null;
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="profile-chip" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        <Avatar name={profile.full_name} id={profile.id} />
        <span className="who"><b className="truncate">{profile.full_name || profile.email}</b><span>{profile.role}</span></span>
      </button>
      {open && (
        <div className="pop menu" role="menu">
          <div style={{ padding: '10px 12px 8px' }}><b className="small">{profile.full_name}</b><div className="xs faint truncate" style={{ maxWidth: 200 }}>{profile.email}</div></div>
          <hr className="sep" style={{ margin: '4px 0' }} />
          <button role="menuitem" onClick={() => { setOpen(false); nav(`/${profile.role}/profile`); }}><UserCircle2 size={17} /> My profile</button>
          <button role="menuitem" onClick={() => { setOpen(false); nav(`/${profile.role}/settings`); }}><Settings size={17} /> Settings</button>
          <button role="menuitem" className="danger" onClick={() => signOut()}><LogOut size={17} /> Log out</button>
        </div>
      )}
    </div>
  );
}

export function AppShell({ role }: { role: Role }) {
  const { profile, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useStoredState('vit-sidebar-collapsed', false);
  const [open, setOpen] = useState(false);
  const badges = useBadges(role).data ?? {};
  const items = NAV[role];
  useEffect(() => { setOpen(false); }, [loc.pathname]);

  const current = [...items].sort((a, b) => b.to.length - a.to.length).find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)));
  const title = current?.label ?? (loc.pathname.endsWith('/notifications') ? 'Notifications' : 'Portal');
  const roleName = role === 'student' ? 'Student portal' : role === 'mentor' ? 'Mentor portal' : 'Admin console';

  return (
    <div className="app-canvas">
      <div className="shell">
        <aside className={cx('sidebar', collapsed && 'collapsed', open && 'open')} aria-label="Main navigation">
          <div className="brand"><LogoMark size={collapsed ? 20 : 52} />{!collapsed && <div className="brand-text"><span>{role} portal</span></div>}</div>
          <nav className="nav">
            {items.map((n) => {
              const b = n.badge ? badges[n.badge] : 0;
              return (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('nav-item', isActive && 'active')} title={collapsed ? n.label : undefined}>
                  {n.icon}<span className="nav-label">{n.label}</span>
                  {b ? <span className="nav-badge">{b}</span> : null}
                </NavLink>
              );
            })}
          </nav>
          <div className="side-footer">
            <button className="nav-item collapse-btn" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand' : undefined}>
              {collapsed ? <ChevronsRight size={20} /> : <ChevronsLeft size={20} />}<span className="nav-label">Collapse</span>
            </button>
            <button className="nav-item" onClick={() => signOut()} title={collapsed ? 'Log out' : undefined}><LogOut size={20} /><span className="nav-label">Log out</span></button>
          </div>
        </aside>
        <div className={cx('sidebar-backdrop', open && 'open')} onClick={() => setOpen(false)} />

        <div className="main-col">
          <header className="topbar">
            <button className="icon-btn show-sm" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
            <div className="title"><div className="crumbs hide-sm">{roleName}{profile?.role === 'admin' ? '' : ''}</div><h1>{title}</h1></div>
            <GlobalSearch />
            <div className="top-actions">
              <button className="icon-btn" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} title="Toggle theme">
                {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
              </button>
              <NotificationBell />
              <ProfileMenu />
            </div>
          </header>
          <main className="content" id="main"><Outlet /></main>
        </div>
      </div>
    </div>
  );
}
