import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react';
import { q, supabase } from '@/lib/supabase';
import { ago } from '@/lib/utils';
import type { AppNotification } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { Chips, Pager, SkeletonList } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { DEFAULT_NOTIF_ICON, NOTIF_ICON } from '@/components/layout/nav';
import { fetchAllNotifications } from '@/components/layout/NotificationBell';

const PAGE = 15;
export default function NotificationsPage() {
  const nav = useNavigate(); const qc = useQueryClient();
  const [tab, setTab] = useState<'all' | 'unread'>('all'); const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['notifications', 'all'], queryFn: fetchAllNotifications });
  const markAll = useMutation({ mutationFn: () => q(supabase.from('notifications').update({ is_read: true }).eq('is_read', false)), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const rows = useMemo(() => (list.data ?? []).filter((n) => tab === 'all' || !n.is_read), [list.data, tab]);
  const unread = (list.data ?? []).filter((n) => !n.is_read).length;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const open = async (n: AppNotification) => { if (!n.is_read) { await supabase.from('notifications').update({ is_read: true }).eq('id', n.id); qc.invalidateQueries({ queryKey: ['notifications'] }); } if (n.link) nav(n.link); };
  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <div className="page-head"><div><h2>Notifications</h2><p>{unread ? `${unread} unread` : 'You’re all caught up'}</p></div>
        <Button variant="soft" icon={<CheckCheck />} disabled={!unread} loading={markAll.isPending} onClick={() => markAll.mutate()}>Mark all as read</Button></div>
      <Chips value={tab} onChange={(t) => { setTab(t); setPage(1); }} options={[{ value: 'all', label: 'All', count: list.data?.length }, { value: 'unread', label: 'Unread', count: unread }]} />
      {list.isLoading ? <SkeletonList n={5} /> : rows.length === 0 ? <div className="card"><EmptyState kind="inbox" title="No notifications" text="Reviews, reminders and announcements will show up here." /></div> : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {rows.slice((page - 1) * PAGE, page * PAGE).map((n) => (
            <button key={n.id} className={`notif-item ${n.is_read ? '' : 'unread'}`} onClick={() => open(n)} style={{ padding: '16px 22px 16px 26px' }}>
              <span className="notif-ico">{NOTIF_ICON[n.type] ?? DEFAULT_NOTIF_ICON}</span>
              <span style={{ minWidth: 0 }}><b style={{ display: 'block' }}>{n.title}</b>{n.body && <span className="muted small" style={{ display: 'block' }}>{n.body}</span>}<span className="xs faint">{ago(n.created_at)}</span></span>
            </button>
          ))}
        </div>
      )}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="notifications" />
    </div>
  );
}
