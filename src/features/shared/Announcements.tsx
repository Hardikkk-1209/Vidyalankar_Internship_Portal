import { useQuery } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import { fetchAll, supabase } from '@/lib/supabase';
import { ago, fmtDateTime } from '@/lib/utils';
import type { Announcement } from '@/lib/types';
import { Badge, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';

export const audienceLabel = (a: Announcement) =>
  a.audience === 'everyone' ? 'Everyone' : a.audience === 'students' ? 'All students' : a.audience === 'mentors' ? 'All mentors'
  : a.audience === 'branches' ? `Branches: ${a.target_branches.join(', ')}` : `Groups: ${a.target_domains.join(', ')}`;

export default function Announcements() {
  const list = useQuery({ queryKey: ['announcements'], queryFn: () => fetchAll<Announcement>((a, b) => supabase.from('announcements').select('*').eq('is_published', true).order('published_at', { ascending: false }).range(a, b)) });
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="page-head"><div><h2>Announcements</h2><p>Notices and opportunities from the college.</p></div></div>
      {list.isLoading ? <SkeletonList n={3} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : !list.data?.length ? (
        <div className="card"><EmptyState kind="inbox" title="No announcements" text="When the college posts something for you, it will appear here." /></div>
      ) : (
        <div className="stack">{list.data.map((a) => (
          <article key={a.id} className="card">
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <span className="notif-ico" style={{ width: 42, height: 42, borderRadius: 14 }}><Megaphone size={19} /></span>
              <div className="grow"><h3>{a.title}</h3><div className="xs muted" title={fmtDateTime(a.published_at)}>{ago(a.published_at)} · <Badge tone="b-brand" plain>{audienceLabel(a)}</Badge></div></div>
            </div>
            <p className="pre" style={{ marginTop: 14 }}>{a.body}</p>
          </article>
        ))}</div>
      )}
    </div>
  );
}
