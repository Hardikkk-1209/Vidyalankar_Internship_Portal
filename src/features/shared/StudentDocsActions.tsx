import { useState } from 'react';
import { Archive, FileStack, FileText } from 'lucide-react';
import { friendlyError } from '@/lib/supabase';
import { loadPortfolio } from '@/lib/portfolio';
import { downloadBlob } from '@/lib/csv';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';

const slug = (s: string) => s.replace(/\W+/g, '_');

/** Download buttons that produce genuine PDFs (images are embedded in new PDFs, never just renamed). */
export function StudentDocsActions({ studentId, name }: { studentId: string; name: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState('');
  const run = (key: string, fn: () => Promise<void>) => async () => {
    setBusy(key); setMsg('Preparing…');
    try { await fn(); } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); setMsg(''); }
  };
  return (
    <div className="row-wrap">
      <Button variant="primary" size="sm" icon={<FileStack />} loading={busy === 'report'} disabled={!!busy && busy !== 'report'}
        onClick={run('report', async () => {
          const d = await loadPortfolio(studentId); const pdf = await import('@/lib/pdf');
          const { blob, skipped } = await pdf.buildConsolidatedReport(d, setMsg);
          downloadBlob(blob, `${slug(name)}-Internship-Report.pdf`);
          toast.success(skipped.length ? `Report ready (${skipped.length} file(s) couldn’t be merged and are listed at the end)` : 'Consolidated report downloaded');
        })}>Consolidated report (PDF)</Button>
      <Button variant="soft" size="sm" icon={<Archive />} loading={busy === 'zip'} disabled={!!busy && busy !== 'zip'}
        onClick={run('zip', async () => {
          const d = await loadPortfolio(studentId); if (!d.files.length) return toast.info('This student has no documents yet.');
          const pdf = await import('@/lib/pdf'); downloadBlob(await pdf.buildDocumentsZip(d, setMsg), `${slug(name)}-Documents.zip`); toast.success('Documents downloaded');
        })}>All documents (ZIP)</Button>
      <Button variant="ghost" size="sm" icon={<FileText />} loading={busy === 'summary'} disabled={!!busy && busy !== 'summary'}
        onClick={run('summary', async () => { const d = await loadPortfolio(studentId); const pdf = await import('@/lib/pdf'); downloadBlob(await pdf.buildPortfolioPdf(d), `${slug(name)}-Portfolio.pdf`); })}>Portfolio summary</Button>
      {busy && <span className="small muted">{msg}</span>}
    </div>
  );
}
