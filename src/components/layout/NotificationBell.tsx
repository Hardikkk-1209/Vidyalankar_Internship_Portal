import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { fetchAll, q, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useOutside } from '@/lib/hooks';
import { ago } from '@/lib/utils';
import type { AppNotification } from '@/lib/types';
import { DEFAULT_NOTIF_ICON, NOTIF_ICON } from './nav';
import { ArtEmpty } from '../ui/Illustrations';

export function NotificationBell() {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const qc = useQueryClient();
  useOutside(ref, () => setOpen(false), open);

  const list = useQuery({
    queryKey: ['notifications', 'recent'],
    queryFn: () => q(supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(20)) as Promise<AppNotification[]>,
    refetchInterval: 45_000,
  });
  const unread = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('is_read', false)).count ?? 0,
    refetchInterval: 45_000,
  });

  // live updates when Realtime is enabled on the table (migration 0006); polling covers the rest
  useEffect(() => {
    if (!profile) return;
    const ch = supabase.channel(`notif-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, () => qc.invalidateQueries({ queryKey: ['notifications'] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [profile, qc]);

  const markAll = useMutation({
    mutationFn: () => q(supabase.from('notifications').update({ is_read: true }).eq('is_read', false)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const open1 = async (n: AppNotification) => {
    setOpen(false);
    if (!n.is_read) { await supabase.from('notifications').update({ is_read: true }).eq('id', n.id); qc.invalidateQueries({ queryKey: ['notifications'] }); }
    if (n.link) nav(n.link);
  };
  const count = unread.data ?? 0;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${count ? `, ${count} unread` : ''}`} aria-expanded={open}>
        <Bell size={19} />{count > 0 && <span className="dot">{count > 99 ? '99+' : count}</span>}
      </button>
      {open && (
        <div className="pop notif-pop" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <b>Notifications</b>
            <div className="row" style={{ gap: 8 }}>
              <button className="link-btn small" disabled={!count || markAll.isPending} onClick={() => markAll.mutate()}><CheckCheck size={14} style={{ verticalAlign: -2 }} /> Mark all read</button>
            </div>
          </div>
          <div className="notif-list">
            {list.isLoading && <p className="muted small" style={{ padding: 20 }}>Loading…</p>}
            {list.data?.length === 0 && <div className="empty"><ArtEmpty kind="inbox" /><h4>You’re all caught up</h4><p>New updates will show up here.</p></div>}
            {list.data?.map((n) => (
              <button key={n.id} className={`notif-item ${n.is_read ? '' : 'unread'}`} onClick={() => open1(n)}>
                <span className="notif-ico">{NOTIF_ICON[n.type] ?? DEFAULT_NOTIF_ICON}</span>
                <span style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 13.5, display: 'block' }}>{n.title}</b>
                  {n.body && <span className="muted small" style={{ display: 'block' }}>{n.body}</span>}
                  <span className="xs faint">{ago(n.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
          <div style={{ padding: 10, borderTop: '1px solid var(--line)', textAlign: 'center' }}>
            <button className="link-btn small" onClick={() => { setOpen(false); nav(`/${profile?.role ?? 'student'}/notifications`); }}>View all notifications</button>
          </div>
        </div>
      )}
    </div>
  );
}

export async function fetchAllNotifications() {
  return fetchAll<AppNotification>((a, b) => supabase.from('notifications').select('*').order('created_at', { ascending: false }).range(a, b));
}
