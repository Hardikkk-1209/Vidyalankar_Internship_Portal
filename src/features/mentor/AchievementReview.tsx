import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Download, Eye, FileType2, HelpCircle, XCircle } from 'lucide-react';
import { friendlyError, supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { downloadOriginal } from '@/lib/files';
import { categoryLabel, fmtDate, VERIFY_LABEL, VERIFY_TONE } from '@/lib/utils';
import type { Achievement, UploadedFile } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { AreaField, Badge } from '@/components/ui/primitives';
import { FilePreviewModal, FileThumb, downloadAsPdf } from '@/components/ui/FileUI';
import { AchievementHistory } from '@/features/student/Achievements';

type Decision = 'verified' | 'rejected' | 'clarification';
const COPY: Record<Decision, { title: string; cta: string; variant: 'ok' | 'danger' | 'warn'; hint: string }> = {
  verified: { title: 'Verify this certificate', cta: 'Verify', variant: 'ok', hint: 'Optional note for the student.' },
  rejected: { title: 'Reject this certificate', cta: 'Reject', variant: 'danger', hint: 'Optional — explaining why helps the student fix it.' },
  clarification: { title: 'Request clarification', cta: 'Send request', variant: 'warn', hint: 'Optional — tell the student what you need to see.' },
};

export function DecisionModal({ a, decision, studentName, onClose }: { a: Achievement; decision: Decision; studentName?: string; onClose: () => void }) {
  const toast = useToast(); const qc = useQueryClient();
  const [fb, setFb] = useState(''); const [busy, setBusy] = useState(false);
  const c = COPY[decision];
  const go = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc('review_achievement', { p_achievement: a.id, p_status: decision, p_feedback: fb.trim() || null }); if (error) throw error;
      toast.success(decision === 'verified' ? 'Certificate verified' : decision === 'rejected' ? 'Certificate rejected' : 'Clarification requested');
      await Promise.all(['mentor-achievements', 'student-achievements', 'ach-history', 'nav-badges'].map((k) => qc.invalidateQueries({ queryKey: [k] }))); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <Modal size="sm" title={c.title} subtitle={`${a.title}${studentName ? ` · ${studentName}` : ''}`} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={c.variant} loading={busy} onClick={go}>{c.cta}</Button></>}>
      <AreaField label="Feedback (optional)" hint={c.hint} rows={4} value={fb} onChange={(e) => setFb(e.target.value)} maxLength={4000} />
    </Modal>
  );
}

export function AchievementReviewCard({ a, files, studentName, readOnly }: { a: Achievement; files: UploadedFile[]; studentName?: string; readOnly?: boolean }) {
  const toast = useToast();
  const [decision, setDecision] = useState<Decision | null>(null); const [preview, setPreview] = useState<UploadedFile | null>(null); const [hist, setHist] = useState(false);
  const first = files[0];
  return (
    <article className="ach-card">
      <button className="ach-thumb" onClick={() => first && setPreview(first)} disabled={!first} aria-label={`Preview ${a.title}`}><FileThumb file={first} /><Badge tone={VERIFY_TONE[a.verification_status]}>{VERIFY_LABEL[a.verification_status]}</Badge></button>
      <div className="ach-body">
        <div><h4>{a.title}</h4>{studentName && <div className="xs muted">{studentName}</div>}</div>
        <div className="ach-meta"><span className="tag">{categoryLabel(a.category)}</span>{a.organisation && <span className="tag">{a.organisation}</span>}<span className="tag">{fmtDate(a.achieved_on)}</span></div>
        {a.description && <p className="small muted" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{a.description}</p>}
        <div className="ach-actions">
          {files.map((f, i) => (
            <span key={f.id} className="row" style={{ gap: 4 }}>
              <Button size="xs" variant="soft" icon={<Eye />} onClick={() => setPreview(f)}>{files.length > 1 ? `Doc ${i + 1}` : 'Preview'}</Button>
              <Button size="xs" variant="ghost" icon={<Download />} aria-label="Download original" onClick={() => downloadOriginal(f).catch((e) => toast.error(friendlyError(e)))} />
              {f.mime_type !== 'application/pdf' && <Button size="xs" variant="ghost" icon={<FileType2 />} aria-label="Download as PDF" title="Download as PDF" onClick={() => downloadAsPdf(f).catch((e) => toast.error(friendlyError(e)))} />}
            </span>
          ))}
          {files.length === 0 && <span className="xs faint">No document attached</span>}
        </div>
        <div className="ach-actions" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          {!readOnly && <>
            <Button size="xs" variant="ok" icon={<BadgeCheck />} disabled={a.verification_status === 'verified'} onClick={() => setDecision('verified')}>Verify</Button>
            <Button size="xs" variant="warn" icon={<HelpCircle />} onClick={() => setDecision('clarification')}>Clarify</Button>
            <Button size="xs" variant="danger" icon={<XCircle />} disabled={a.verification_status === 'rejected'} onClick={() => setDecision('rejected')}>Reject</Button>
          </>}
          <Button size="xs" variant="ghost" onClick={() => setHist(true)}>History</Button>
        </div>
      </div>
      {decision && <DecisionModal a={a} decision={decision} studentName={studentName} onClose={() => setDecision(null)} />}
      {preview && <FilePreviewModal file={preview} onClose={() => setPreview(null)} />}
      {hist && <AchievementHistory a={a} onClose={() => setHist(false)} />}
    </article>
  );
}
