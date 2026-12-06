import { q, supabase, SUPABASE_ANON_KEY, SUPABASE_URL, friendlyError } from './supabase';
import { downloadBlob } from './csv';
import type { Bucket, UploadedFile } from './types';

export const MAX_BYTES = 10 * 1024 * 1024;
export const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
type Mime = UploadedFile['mime_type'];

/** Check size, extension and the file's real signature ("magic bytes") — not just its name. */
export async function validateFile(file: File): Promise<Mime> {
  if (file.size === 0) throw new Error(`"${file.name}" is empty.`);
  if (file.size > MAX_BYTES) throw new Error(`"${file.name}" is larger than 10 MB.`);
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) throw new Error(`"${file.name}": only PDF, JPG and PNG files are allowed.`);
  const h = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isPdf = h[0] === 0x25 && h[1] === 0x50 && h[2] === 0x44 && h[3] === 0x46;
  const isJpg = h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
  const isPng = h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47;
  if (ext === 'pdf' && isPdf) return 'application/pdf';
  if ((ext === 'jpg' || ext === 'jpeg') && isJpg) return 'image/jpeg';
  if (ext === 'png' && isPng) return 'image/png';
  throw new Error(`"${file.name}" doesn't look like a real ${ext.toUpperCase()} file.`);
}

const safeName = (n: string) => n.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(-80) || 'file';

export interface UploadOpts {
  file: File;
  bucket: Bucket;
  ownerId: string;
  kind: UploadedFile['kind'];
  parent: { weekly_update_id?: string; achievement_id?: string; internship_id?: string };
  onProgress?: (pct: number) => void;
}

function xhrUpload(bucket: string, path: string, file: File, token: string, onProgress?: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = 'Upload failed';
      try { msg = JSON.parse(xhr.responseText).message || msg; } catch { /* ignore */ }
      reject(new Error(friendlyError(msg)));
    };
    xhr.onerror = () => reject(new Error('Network problem while uploading. Please try again.'));
    const body = new FormData();
    body.append('cacheControl', '3600');
    body.append('', file);
    xhr.send(body);
  });
}

export async function uploadStudentFile(o: UploadOpts): Promise<UploadedFile> {
  const mime = await validateFile(o.file);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Your session expired. Please log in again.');
  const path = `${o.ownerId}/${crypto.randomUUID()}-${safeName(o.file.name)}`;
  await xhrUpload(o.bucket, path, o.file, session.access_token, o.onProgress);
  const { data, error } = await supabase.from('uploaded_files').insert({
    owner_id: o.ownerId, bucket: o.bucket, path, original_name: o.file.name.slice(0, 255),
    mime_type: mime, size_bytes: o.file.size, kind: o.kind, ...o.parent,
  }).select().single();
  if (error) {
    await supabase.storage.from(o.bucket).remove([path]); // don't leave an orphan object behind
    throw new Error(friendlyError(error));
  }
  return data as UploadedFile;
}

/** Short-lived (2 min) signed URL. Access is decided by storage RLS, not by the URL being secret. */
export async function signedUrl(f: Pick<UploadedFile, 'bucket' | 'path'>, download?: string | boolean) {
  const { data, error } = await supabase.storage.from(f.bucket).createSignedUrl(f.path, 120, download ? { download } : undefined);
  if (error || !data) throw new Error(friendlyError(error ?? 'Could not open this file'));
  return data.signedUrl;
}

export async function downloadOriginal(f: UploadedFile) {
  const url = await signedUrl(f, f.original_name);
  const a = document.createElement('a'); a.href = url; a.download = f.original_name; document.body.appendChild(a); a.click(); a.remove();
}

export async function fetchBytes(f: UploadedFile): Promise<Uint8Array> {
  const res = await fetch(await signedUrl(f));
  if (!res.ok) throw new Error(`Could not download ${f.original_name}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Row first (RLS blocks it for locked files), then the stored object. */
export async function deleteStudentFile(f: UploadedFile) {
  await q(supabase.from('uploaded_files').delete().eq('id', f.id).select('id').single());
  await supabase.storage.from(f.bucket).remove([f.path]);
}

export async function saveBlob(blob: Blob, name: string) { downloadBlob(blob, name); }
export const isImage = (f: Pick<UploadedFile, 'mime_type'>) => f.mime_type.startsWith('image/');
