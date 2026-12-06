import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, History, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { fetchAll, friendlyError, q, supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { deleteStudentFile, downloadOriginal } from '@/lib/files';
import { categoryLabel, CATEGORIES, fmtDate, fmtDateTime, REVIEW_LABEL, REVIEW_TONE, VERIFY_LABEL, VERIFY_TONE } from '@/lib/utils';
import type { Achievement, MentorReview, UploadedFile } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/Confirm';
import { Modal } from '@/components/ui/Modal';
import { Badge, Chips, SkeletonList } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';
import { FilePreviewModal, FileThumb } from '@/components/ui/FileUI';
import { useAchievements, useMyFiles } from './data';
import { AchievementForm } from './AchievementForm';

export function AchievementHistory({ a, onClose }: { a: Achievement; onClose: () => void }) {
  const r = useQuery({ queryKey: ['ach-history', a.id], queryFn: () => q(supabase.from('mentor_reviews').select('*').eq('achievement_id', a.id).order('created_at', { ascending: false })) as Promise<MentorReview[]> });
  return (
    <Modal title="Verification history" subtitle={a.title} onClose={onClose}>
      {r.isLoading ? <SkeletonList n={2} /> : !r.data?.length ? <EmptyState kind="reviews" title="Not reviewed yet" text="Your mentor’s decisions and feedback will appear here." /> : (
        <div className="timeline">{r.data.map((x) => (
          <div className="tl-item" key={x.id}><span className={`tl-dot ${x.status === 'verified' ? 'ok' : x.status === 'rejected' ? 'bad' : 'warn'}`}><History size={15} /></span>
            <div className="tl-body"><Badge tone={REVIEW_TONE[x.status]}>{REVIEW_LABEL[x.status]}</Badge><div className="when" style={{ marginTop: 4 }}>{fmtDateTime(x.created_at)}</div>{x.feedback && <div className="quote small pre" style={{ marginTop: 6 }}>{x.feedback}</div>}</div></div>
        ))}</div>
      )}
    </Modal>
  );
}

export default function Achievements() {
  const list = useAchievements(); const files = useMyFiles();
  const toast = useToast(); const confirm = useConfirm(); const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const [cat, setCat] = useState<'all' | string>('all');
  const [term, setTerm] = useState(sp.get('q') ?? '');
  const [form, setForm] = useState<{ edit?: Achievement } | null>(sp.get('new') ? {} : null);
  const [preview, setPreview] = useState<UploadedFile | null>(null);
  const [hist, setHist] = useState<Achievement | null>(null);

  const byAch = useMemo(() => { const m = new Map<string, UploadedFile[]>(); (files.data ?? []).forEach((f) => f.achievement_id && m.set(f.achievement_id, [...(m.get(f.achievement_id) ?? []), f])); return m; }, [files.data]);
  const latest = useQuery({
    queryKey: ['ach-latest'], enabled: !!list.data?.length,
    queryFn: () => fetchAll<MentorReview>((a, b) => supabase.from('mentor_reviews').select('*').not('achievement_id', 'is', null).order('created_at', { ascending: false }).range(a, b)),
  });
  const lastFb = useMemo(() => { const m = new Map<string, MentorReview>(); (latest.data ?? []).forEach((r) => r.achievement_id && !m.has(r.achievement_id) && m.set(r.achievement_id, r)); return m; }, [latest.data]);

  const all = list.data ?? [];
  const counts = useMemo(() => { const m: Record<string, number> = {}; all.forEach((a) => { m[a.category] = (m[a.category] ?? 0) + 1; }); return m; }, [all]);
  const shown = all.filter((a) => (cat === 'all' || a.category === cat) && (!term.trim() || [a.title, a.organisation, a.description].join(' ').toLowerCase().includes(term.trim().toLowerCase())));

  const remove = async (a: Achievement) => {
    if (!(await confirm({ title: 'Delete this achievement?', message: `“${a.title}” and its documents will be permanently removed. This can’t be undone.`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      for (const f of byAch.get(a.id) ?? []) await deleteStudentFile(f);
      await q(supabase.from('achievements').delete().eq('id', a.id).select('id').single());
      toast.success('Achievement deleted');
      await Promise.all(['achievements', 'files'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    } catch (e) { toast.error(friendlyError(e)); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Certificates & achievements</h2><p>Everything you’ve earned — certificates, hackathons, publications and more — verified by your mentor.</p></div>
        <Button icon={<Plus />} onClick={() => setForm({})}>Add achievement</Button>
      </div>

      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={term} placeholder="Search title or organisation" onChange={(e) => setTerm(e.target.value)} aria-label="Search achievements" /></label>
        <span className="muted small">{shown.length} of {all.length}</span>
      </div>
      <Chips value={cat} onChange={setCat} options={[{ value: 'all', label: 'All', count: all.length }, ...CATEGORIES.filter((c) => counts[c.value]).map((c) => ({ value: c.value, label: c.label, count: counts[c.value] }))]} />

      {list.isLoading ? <SkeletonList n={3} /> : shown.length === 0 ? (
        <div className="card"><EmptyState kind="files" title={all.length ? 'Nothing matches your filters' : 'No achievements yet'} text={all.length ? 'Try a different category or search.' : 'Upload your first certificate — course completions, workshops, hackathons, publications and more.'}
          action={!all.length ? <Button size="sm" icon={<Plus />} onClick={() => setForm({})}>Add your first achievement</Button> : undefined} /></div>
      ) : (
        <div className="gallery">
          {shown.map((a) => {
            const fs = byAch.get(a.id) ?? []; const first = fs[0]; const fb = lastFb.get(a.id);
            return (
              <article key={a.id} className="ach-card">
                <button className="ach-thumb" onClick={() => first && setPreview(first)} disabled={!first} aria-label={`Preview ${a.title}`}>
                  <FileThumb file={first} /><Badge tone={VERIFY_TONE[a.verification_status]}>{VERIFY_LABEL[a.verification_status]}</Badge>
                </button>
                <div className="ach-body">
                  <h4>{a.title}</h4>
                  <div className="ach-meta"><span className="tag">{categoryLabel(a.category)}</span>{a.organisation && <span className="tag">{a.organisation}</span>}<span className="tag">{fmtDate(a.achieved_on)}</span></div>
                  {fb?.feedback && (a.verification_status === 'clarification' || a.verification_status === 'rejected') && <div className={`quote small ${a.verification_status === 'rejected' ? 'bad' : 'warn'}`}>{fb.feedback}</div>}
                  <div className="ach-actions">
                    {first && <Button size="xs" variant="soft" icon={<Eye />} onClick={() => setPreview(first)}>Preview</Button>}
                    {first && <Button size="xs" variant="ghost" icon={<Download />} onClick={() => downloadOriginal(first).catch((e) => toast.error(friendlyError(e)))}>Download</Button>}
                    <Button size="xs" variant="ghost" icon={<History />} onClick={() => setHist(a)}>History</Button>
                    {a.verification_status !== 'verified' && <><Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => setForm({ edit: a })} aria-label="Edit" /><Button size="xs" variant="danger" icon={<Trash2 />} onClick={() => remove(a)} aria-label="Delete" /></>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {form && <AchievementForm achievement={form.edit} onClose={() => { setForm(null); if (sp.get('new')) setSp({}, { replace: true }); }} />}
      {preview && <FilePreviewModal file={preview} onClose={() => setPreview(null)} />}
      {hist && <AchievementHistory a={hist} onClose={() => setHist(null)} />}
    </div>
  );
}
