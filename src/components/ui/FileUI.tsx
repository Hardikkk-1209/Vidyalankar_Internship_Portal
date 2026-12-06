import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, FileImage, FileText, FileType2, Trash2, UploadCloud } from 'lucide-react';
import { ACCEPT, deleteStudentFile, downloadOriginal, isImage, signedUrl, uploadStudentFile, validateFile } from '@/lib/files';
import { downloadBlob } from '@/lib/csv';
import { friendlyError } from '@/lib/supabase';
import { cx, fileSize } from '@/lib/utils';
import type { Bucket, UploadedFile } from '@/lib/types';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from './Confirm';
import { Modal } from './Modal';
import { Button } from './Button';

/* ---------- drag & drop area ---------- */
export function Dropzone({ onFiles, multiple, title = 'Drag & drop files here', hint = 'PDF, JPG or PNG · up to 10 MB each', disabled }: {
  onFiles: (f: File[]) => void; multiple?: boolean; title?: string; hint?: string; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (!disabled) onFiles([...e.dataTransfer.files]); };
  return (
    <div className={cx('dropzone', over && 'over')} role="button" tabIndex={0} aria-disabled={disabled}
      onClick={() => !disabled && input.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <span className="dz-ico"><UploadCloud size={22} /></span>
      <b>{title}</b>
      <span className="small">or <u>browse your device</u></span>
      <span className="xs faint">{hint}</span>
      <input ref={input} type="file" hidden accept={ACCEPT} multiple={multiple} onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </div>
  );
}

/* ---------- thumbnails & preview ---------- */
export function useFileUrl(f: Pick<UploadedFile, 'id' | 'bucket' | 'path'> | undefined, enabled = true) {
  return useQuery({ queryKey: ['file-url', f?.id], queryFn: () => signedUrl(f!), enabled: !!f && enabled, staleTime: 90_000, retry: 1 });
}

export function FileThumb({ file, fallback }: { file?: UploadedFile; fallback?: ReactNode }) {
  const { data } = useFileUrl(file, !!file && isImage(file));
  if (file && isImage(file) && data) return <img src={data} alt={file.original_name} loading="lazy" />;
  return <>{fallback ?? <span className="ph"><FileText size={30} />{file ? 'PDF document' : 'No document'}</span>}</>;
}

export async function downloadAsPdf(f: UploadedFile) {
  const { fileAsPdfBlob, pdfName } = await import('@/lib/pdf');
  downloadBlob(await fileAsPdfBlob(f), pdfName(f));
}

export function FilePreviewModal({ file, onClose }: { file: UploadedFile; onClose: () => void }) {
  const { data, isLoading, error } = useFileUrl(file);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Modal size="lg" title={file.original_name} subtitle={`${file.mime_type === 'application/pdf' ? 'PDF' : 'Image'} · ${fileSize(file.size_bytes)}`} onClose={onClose}
      footer={<>
        <Button variant="ghost" icon={<Download />} onClick={() => downloadOriginal(file).catch((e) => toast.error(friendlyError(e)))}>Download original</Button>
        {isImage(file) && <Button variant="soft" icon={<FileType2 />} loading={busy} onClick={async () => { setBusy(true); try { await downloadAsPdf(file); } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); } }}>Download as PDF</Button>}
      </>}>
      <div style={{ minHeight: 360, display: 'grid', placeItems: 'center', background: 'var(--panel-2)', borderRadius: 16, overflow: 'hidden' }}>
        {isLoading && <span className="muted">Loading preview…</span>}
        {error ? <span className="muted">Couldn’t load this file.</span> : null}
        {data && (isImage(file) ? <img src={data} alt={file.original_name} style={{ maxHeight: '64vh', objectFit: 'contain' }} /> : <iframe title={file.original_name} src={data} style={{ width: '100%', height: '64vh', border: 0 }} />)}
      </div>
    </Modal>
  );
}

/* ---------- list of stored files ---------- */
export function FileRow({ file, onDelete, canDelete }: { file: UploadedFile; onDelete?: () => void; canDelete?: boolean }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="file-row">
      <span className={cx('f-ico', isImage(file) && 'img')}>{isImage(file) ? <FileImage size={18} /> : <FileText size={18} />}</span>
      <div className="f-meta"><b className="truncate">{file.original_name}</b><span>{fileSize(file.size_bytes)}</span></div>
      <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => setOpen(true)} aria-label={`Preview ${file.original_name}`} title="Preview"><Eye size={16} /></button>
      <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => downloadOriginal(file).catch((e) => toast.error(friendlyError(e)))} aria-label={`Download ${file.original_name}`} title="Download"><Download size={16} /></button>
      {isImage(file) && (
        <button className="icon-btn" style={{ width: 34, height: 34 }} disabled={busy} title="Save as PDF" aria-label={`Download ${file.original_name} as PDF`}
          onClick={async () => { setBusy(true); try { await downloadAsPdf(file); } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); } }}><FileType2 size={16} /></button>
      )}
      {canDelete && <button className="icon-btn" style={{ width: 34, height: 34, color: 'var(--bad)' }} onClick={onDelete} aria-label={`Remove ${file.original_name}`} title="Remove"><Trash2 size={16} /></button>}
      {open && <FilePreviewModal file={file} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function FileList({ files, canDelete, onChanged, empty }: { files: UploadedFile[]; canDelete?: boolean; onChanged?: () => void; empty?: string }) {
  const toast = useToast(); const confirm = useConfirm();
  if (!files.length) return empty ? <p className="muted small">{empty}</p> : null;
  return (
    <div className="file-list">
      {files.map((f) => (
        <FileRow key={f.id} file={f} canDelete={canDelete} onDelete={async () => {
          if (!(await confirm({ title: 'Remove this file?', message: `“${f.original_name}” will be deleted.`, confirmLabel: 'Remove', danger: true }))) return;
          try { await deleteStudentFile(f); toast.success('File removed'); onChanged?.(); } catch (e) { toast.error(friendlyError(e)); }
        }} />
      ))}
    </div>
  );
}

/* ---------- uploader (validates, shows progress, stores metadata) ---------- */
interface Up { key: string; name: string; pct: number }
export function FileUploader({ ownerId, bucket, kind, ensureParent, files, onChanged, readOnly, title, hint, maxFiles = 10 }: {
  ownerId: string; bucket: Bucket; kind: UploadedFile['kind'];
  ensureParent: () => Promise<{ weekly_update_id?: string; achievement_id?: string; internship_id?: string }>;
  files: UploadedFile[]; onChanged: () => void; readOnly?: boolean; title?: string; hint?: string; maxFiles?: number;
}) {
  const toast = useToast();
  const [ups, setUps] = useState<Up[]>([]);
  const run = async (picked: File[]) => {
    if (!picked.length) return;
    if (files.length + ups.length + picked.length > maxFiles) return toast.error(`You can attach up to ${maxFiles} files here.`);
    const ok: File[] = [];
    for (const f of picked) { try { await validateFile(f); ok.push(f); } catch (e) { toast.error(friendlyError(e)); } }
    if (!ok.length) return;
    let parent;
    try { parent = await ensureParent(); } catch (e) { return toast.error(friendlyError(e)); }
    await Promise.all(ok.map(async (file) => {
      const key = crypto.randomUUID();
      setUps((u) => [...u, { key, name: file.name, pct: 0 }]);
      try {
        await uploadStudentFile({ file, bucket, ownerId, kind, parent, onProgress: (pct) => setUps((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))) });
        onChanged();
      } catch (e) { toast.error(friendlyError(e)); }
      finally { setUps((u) => u.filter((x) => x.key !== key)); }
    }));
  };
  return (
    <div className="stack-sm">
      {!readOnly && <Dropzone onFiles={run} multiple title={title} hint={hint} />}
      {ups.map((u) => (
        <div key={u.key} className="file-row"><span className="f-ico"><UploadCloud size={18} /></span>
          <div className="f-meta"><b className="truncate">{u.name}</b><div className="upload-bar"><i style={{ width: `${u.pct}%` }} /></div></div><span className="small strong mono">{u.pct}%</span></div>
      ))}
      <FileList files={files} canDelete={!readOnly} onChanged={onChanged} empty={readOnly ? 'No files attached.' : undefined} />
    </div>
  );
}
