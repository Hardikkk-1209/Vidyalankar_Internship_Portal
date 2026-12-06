import { FileText, X } from 'lucide-react';
import { Dropzone, FileList } from '@/components/ui/FileUI';
import { validateFile } from '@/lib/files';
import { friendlyError } from '@/lib/supabase';
import { fileSize } from '@/lib/utils';
import { useToast } from '@/context/ToastContext';
import type { UploadedFile } from '@/lib/types';

/**
 * Offer letter picker for the internship form.
 * - already uploaded  → shows the stored file (preview / download / remove)
 * - nothing yet       → drop zone; the chosen file is uploaded together with "Save"
 */
export function OfferLetterField({ stored, staged, onStage, onChanged }: {
  stored?: UploadedFile; staged: File | null; onStage: (f: File | null) => void; onChanged: () => void;
}) {
  const toast = useToast();
  const pick = async (files: File[]) => {
    const file = files[0]; if (!file) return;
    try { await validateFile(file); onStage(file); } catch (e) { toast.error(friendlyError(e)); }
  };
  return (
    <div className="stack-sm">
      <div><b className="small">Offer letter <span className="faint" style={{ fontWeight: 500 }}>(optional)</span></b>
        <p className="muted xs">Your mentor will be able to see it on your profile.</p></div>
      {stored ? <FileList files={[stored]} canDelete onChanged={onChanged} />
        : staged ? (
          <div className="file-row"><span className="f-ico"><FileText size={18} /></span>
            <div className="f-meta"><b className="truncate">{staged.name}</b><span>{fileSize(staged.size)} · uploads when you save</span></div>
            <button type="button" className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => onStage(null)} aria-label="Remove chosen file" title="Remove"><X size={16} /></button>
          </div>
        ) : <Dropzone onFiles={pick} title="Upload your offer letter" hint="PDF, JPG or PNG · up to 10 MB" />}
    </div>
  );
}
