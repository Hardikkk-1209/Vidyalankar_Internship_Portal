import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X, FileText } from 'lucide-react';
import { fetchAll, friendlyError, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { uploadStudentFile, validateFile } from '@/lib/files';
import { CATEGORIES, fileSize, isoDay } from '@/lib/utils';
import type { Achievement, Category, UploadedFile } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Alert, AreaField, SelectField, TextField } from '@/components/ui/primitives';
import { Dropzone, FileUploader } from '@/components/ui/FileUI';

const MAX_DOCS = 3;

export function AchievementForm({ achievement, onClose }: { achievement?: Achievement; onClose: () => void }) {
  const { profile } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [f, setF] = useState({ title: achievement?.title ?? '', category: (achievement?.category ?? 'online_course') as Category, organisation: achievement?.organisation ?? '', achieved_on: achievement?.achieved_on ?? isoDay(new Date()), description: achievement?.description ?? '' });
  const [staged, setStaged] = useState<File[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const refresh = () => Promise.all(['achievements', 'files', 'reviews'].map((k) => qc.invalidateQueries({ queryKey: [k] })));

  const existing = useQuery({
    queryKey: ['ach-files', achievement?.id], enabled: !!achievement,
    queryFn: () => fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').eq('achievement_id', achievement!.id).order('created_at').range(a, b)),
  });

  const pick = async (files: File[]) => {
    const ok: File[] = [];
    for (const file of files) {
      if (staged.length + ok.length >= MAX_DOCS) { toast.error(`You can attach up to ${MAX_DOCS} documents.`); break; }
      try { await validateFile(file); ok.push(file); } catch (e) { toast.error(friendlyError(e)); }
    }
    setStaged((s) => [...s, ...ok]);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (!f.title.trim()) v.title = 'Give your achievement a title.';
    if (!f.achieved_on) v.achieved_on = 'Choose the date.';
    else if (f.achieved_on > isoDay(new Date())) v.achieved_on = 'The date can’t be in the future.';
    if (!achievement && staged.length === 0) v.file = 'Attach the certificate or supporting document.';
    setErrs(v); if (Object.keys(v).length || !profile) return;
    setBusy(true);
    try {
      const payload = { title: f.title.trim(), category: f.category, organisation: f.organisation.trim(), achieved_on: f.achieved_on, description: f.description.trim() };
      if (achievement) {
        const { error } = await supabase.from('achievements').update(payload).eq('id', achievement.id); if (error) throw error;
        toast.success('Achievement updated — sent for verification again'); await refresh(); return onClose();
      }
      const { data, error } = await supabase.from('achievements').insert({ ...payload, student_id: profile.id }).select().single();
      if (error) throw error;
      const a = data as Achievement; let failed = 0;
      for (const file of staged) {
        try { await uploadStudentFile({ file, bucket: 'achievement-documents', ownerId: profile.id, kind: 'achievement', parent: { achievement_id: a.id }, onProgress: (p) => setProgress((x) => ({ ...x, [file.name]: p })) }); }
        catch (x) { failed++; toast.error(friendlyError(x)); }
      }
      await refresh();
      if (failed) toast.info('Saved, but some files failed. Open the card and use Edit to add them again.'); else toast.success('Added — your mentor has been notified');
      onClose();
    } catch (x) { toast.error(friendlyError(x)); } finally { setBusy(false); }
  };

  return (
    <Modal title={achievement ? 'Edit achievement' : 'Add certificate or achievement'} subtitle="Your mentor will be notified and can verify it." size="lg" onClose={() => !busy && onClose()}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" form="ach-form" loading={busy}>{achievement ? 'Save changes' : 'Add achievement'}</Button></>}>
      <form id="ach-form" onSubmit={save} className="stack" noValidate>
        {achievement && achievement.verification_status !== 'pending' && <Alert kind="info">Saving changes sends this back to your mentor for verification.</Alert>}
        <div className="form-grid">
          <div className="full"><TextField label="Achievement title" value={f.title} onChange={set('title')} error={errs.title} placeholder="e.g. Smart India Hackathon — Finalist" maxLength={200} required /></div>
          <SelectField label="Category" value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</SelectField>
          <TextField label="Issuing organisation" value={f.organisation} onChange={set('organisation')} placeholder="e.g. Coursera, IEEE, MHRD" maxLength={200} />
          <TextField label="Date of achievement" type="date" max={isoDay(new Date())} value={f.achieved_on} onChange={set('achieved_on')} error={errs.achieved_on} required />
          <div className="full"><AreaField label="Description" rows={3} value={f.description} onChange={set('description')} placeholder="What was it for? What did you do or learn?" maxLength={4000} /></div>
        </div>
        <div className="stack-sm">
          <span className="label">Certificate / document {achievement ? '' : '*'}</span>
          {achievement ? (
            <FileUploader ownerId={profile!.id} bucket="achievement-documents" kind="achievement" ensureParent={async () => ({ achievement_id: achievement.id })}
              files={existing.data ?? []} onChanged={() => { existing.refetch(); refresh(); }} maxFiles={MAX_DOCS} />
          ) : (
            <>
              <Dropzone multiple onFiles={pick} title="Drag & drop your certificate" disabled={busy} />
              {errs.file && <span className="err small" style={{ color: 'var(--bad)' }}>{errs.file}</span>}
              {staged.map((file) => (
                <div className="file-row" key={file.name + file.size}>
                  <span className="f-ico"><FileText size={18} /></span>
                  <div className="f-meta"><b className="truncate">{file.name}</b><span>{fileSize(file.size)}</span>{busy && <div className="upload-bar"><i style={{ width: `${progress[file.name] ?? 0}%` }} /></div>}</div>
                  {!busy && <button type="button" className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => setStaged((s) => s.filter((x) => x !== file))} aria-label={`Remove ${file.name}`}><X size={16} /></button>}
                </div>
              ))}
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
