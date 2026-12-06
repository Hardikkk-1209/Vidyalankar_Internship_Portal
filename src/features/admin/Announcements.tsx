import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Send } from 'lucide-react';
import { fetchAll, friendlyError, supabase } from '@/lib/supabase';
import { ago, uniqBy } from '@/lib/utils';
import type { Announcement } from '@/lib/types';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/Confirm';
import { AreaField, Badge, SelectField, SkeletonList, TextField } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { audienceLabel } from '../shared/Announcements';
import { useDirectory } from './data';

type Aud = Announcement['audience'];
export default function Announcements() {
  const toast = useToast(); const qc = useQueryClient(); const confirm = useConfirm(); const dir = useDirectory();
  const list = useQuery({ queryKey: ['announcements'], queryFn: () => fetchAll<Announcement>((a, b) => supabase.from('announcements').select('*').eq('is_published', true).order('published_at', { ascending: false }).range(a, b)) });
  const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [aud, setAud] = useState<Aud>('everyone'); const [picked, setPicked] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const opts = useMemo(() => {
    const f = (g: (s: NonNullable<typeof dir.data>[number]) => string | null) => uniqBy(dir.data ?? [], g).map((x) => x.label);
    return { branches: f((s) => s.branch), domains: f((s) => s.domain) };
  }, [dir.data]);
  const choices = aud === 'branches' ? opts.branches : aud === 'domains' ? opts.domains : [];
  const toggle = (v: string) => setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  const audienceHint = aud === 'everyone' ? 'All active students and mentors' : aud === 'students' ? 'All active students' : aud === 'mentors' ? 'All approved mentors' : aud === 'branches' ? 'Students in the selected branches' : 'Students interning in the selected domains';
  const valid = title.trim().length >= 3 && body.trim().length >= 3 && (choices.length === 0 || picked.length > 0 || (aud !== 'branches' && aud !== 'domains'));

  const send = async () => {
    const ok = await confirm({ title: 'Publish announcement?', confirmLabel: 'Publish', message: <>This notifies <b>{audienceHint.toLowerCase()}</b> immediately. Published announcements can’t be edited.</> });
    if (!ok) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('publish_announcement', { p_title: title.trim(), p_body: body.trim(), p_audience: aud, p_branches: aud === 'branches' ? picked : [], p_domains: aud === 'domains' ? picked : [] });
      if (error) throw error; toast.success('Announcement published'); setTitle(''); setBody(''); setPicked([]); setAud('everyone');
      await qc.invalidateQueries({ queryKey: ['announcements'] });
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <div className="page-head"><div><h2>Announcements</h2><p>Send notices to everyone, a role, or specific branches and internship domains.</p></div></div>
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="card"><div className="card-head"><h3>New announcement</h3></div>
          <div className="stack-sm">
            <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
            <AreaField label="Message" rows={6} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
            <SelectField label="Audience" hint={audienceHint} value={aud} onChange={(e) => { setAud(e.target.value as Aud); setPicked([]); }}>
              <option value="everyone">Everyone</option><option value="students">All students</option><option value="mentors">All mentors</option><option value="branches">Specific branches</option><option value="domains">Specific internship domains</option></SelectField>
            {(aud === 'branches' || aud === 'domains') && (choices.length === 0 ? <p className="small muted">No {aud} on record yet.</p> : (
              <div className="row-wrap" style={{ gap: 8 }}>{choices.map((c) => <button key={c} type="button" className={`chip ${picked.includes(c) ? 'on' : ''}`} aria-pressed={picked.includes(c)} onClick={() => toggle(c)}>{c}</button>)}</div>))}
            <div><Button icon={<Send />} loading={busy} disabled={!valid} onClick={send}>Publish</Button></div>
          </div></div>
        <div className="stack"><h3>Published</h3>
          {list.isLoading ? <SkeletonList n={3} /> : !list.data?.length ? <div className="card"><EmptyState kind="inbox" title="Nothing published yet" /></div> : list.data.map((a) => (
            <article key={a.id} className="card"><div className="row" style={{ alignItems: 'flex-start' }}><span className="notif-ico"><Megaphone size={18} /></span><div className="grow"><b>{a.title}</b><div className="xs muted">{ago(a.published_at)} · <Badge tone="b-brand" plain>{audienceLabel(a)}</Badge></div></div></div><p className="pre small muted" style={{ marginTop: 10 }}>{a.body}</p></article>))}
        </div>
      </div>
    </div>
  );
}
