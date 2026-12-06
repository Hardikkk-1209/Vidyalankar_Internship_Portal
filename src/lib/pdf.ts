// PDF generation. Heavy libraries are imported lazily so the main bundle stays small.
import type { PortfolioData } from './portfolio';
import type { Achievement, MentorReview, UploadedFile, WeeklyRevision, WeeklyUpdate } from './types';
import { fetchBytes } from './files';
import { categoryLabel, fmtDate, fmtDateTime, durationLabel, REVIEW_LABEL, VERIFY_LABEL, WEEKLY_LABEL } from './utils';

const BRAND: [number, number, number] = [79, 62, 190];
const ACCENT: [number, number, number] = [255, 143, 98];
const INK: [number, number, number] = [30, 28, 58];
const MUTED: [number, number, number] = [110, 107, 135];
export const COLLEGE = 'Vidyalankar Institute of Technology';

/** jsPDF's built-in fonts are Latin-1: swap typographic characters and drop what can't be drawn. */
const latin = (s: string | null | undefined) =>
  (s ?? '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/•/g, '*').replace(/…/g, '...').replace(/ /g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');

async function newDoc(orientation: 'p' | 'l' = 'p') {
  const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  return { doc, autoTable: at.autoTable ?? (at as unknown as { default: typeof at.autoTable }).default };
}
type Doc = Awaited<ReturnType<typeof newDoc>>['doc'];
type AutoTable = Awaited<ReturnType<typeof newDoc>>['autoTable'];

function band(doc: Doc, title: string, subtitle: string) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BRAND); doc.rect(0, 0, w, 96, 'F');
  doc.setFillColor(...ACCENT); doc.circle(w - 54, 38, 14, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text(COLLEGE.toUpperCase(), 40, 36);
  doc.setFontSize(22); doc.text(latin(title), 40, 64);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(220, 218, 245);
  doc.text(latin(subtitle), 40, 82);
  doc.setTextColor(...INK);
}

function footers(doc: Doc, label: string) {
  const n = doc.getNumberOfPages();
  const w = doc.internal.pageSize.getWidth(); const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(230, 226, 220); doc.line(40, h - 40, w - 40, h - 40);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
    doc.text(latin(`${COLLEGE}  |  ${label}  |  Generated on ${fmtDate(new Date())}`), 40, h - 26);
    doc.text(`Page ${i} of ${n}`, w - 40, h - 26, { align: 'right' });
  }
}

function heading(doc: Doc, text: string, y: number) {
  const h = doc.internal.pageSize.getHeight();
  if (y > h - 120) { doc.addPage(); y = 56; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...BRAND);
  doc.text(latin(text), 40, y);
  doc.setDrawColor(...ACCENT); doc.setLineWidth(2); doc.line(40, y + 6, 64, y + 6); doc.setLineWidth(1);
  doc.setTextColor(...INK);
  return y + 24;
}

function paragraph(doc: Doc, text: string, y: number, opts: { size?: number; color?: [number, number, number]; indent?: number } = {}) {
  const w = doc.internal.pageSize.getWidth(); const h = doc.internal.pageSize.getHeight();
  const x = 40 + (opts.indent ?? 0);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(opts.size ?? 10); doc.setTextColor(...(opts.color ?? INK));
  const lines: string[] = doc.splitTextToSize(latin(text) || '-', w - 80 - (opts.indent ?? 0));
  for (const line of lines) {
    if (y > h - 60) { doc.addPage(); y = 56; }
    doc.text(line, x, y); y += (opts.size ?? 10) * 1.45;
  }
  doc.setTextColor(...INK);
  return y + 4;
}

const lastY = (doc: Doc) => ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100);
const tableStyle = {
  styles: { font: 'helvetica', fontSize: 9, cellPadding: 6, textColor: INK, lineColor: [233, 228, 220] as [number, number, number], lineWidth: 0.5, overflow: 'linebreak' as const },
  headStyles: { fillColor: BRAND, textColor: [255, 255, 255] as [number, number, number], fontStyle: 'bold' as const },
  alternateRowStyles: { fillColor: [250, 248, 245] as [number, number, number] },
  margin: { left: 40, right: 40 },
};

function writePortfolio(doc: Doc, autoTable: AutoTable, d: PortfolioData, withDividerNote?: string) {
  const { profile: p, internship: i } = d;
  band(doc, p.full_name || 'Student', 'Internship & Achievement Portfolio');
  let y = 126;

  y = heading(doc, 'Student information', y);
  autoTable(doc, { ...tableStyle, startY: y, theme: 'plain', body: [
    ['Name', latin(p.full_name)], ['Branch', latin(p.branch) || '-'], ['Roll number', latin(p.roll_number) || '-'], ['College email', latin(p.email)],
  ], columnStyles: { 0: { fontStyle: 'bold', cellWidth: 110, textColor: MUTED } } });
  y = lastY(doc) + 22;

  y = heading(doc, 'Internship details', y);
  if (i) {
    const reviewed = d.weekly.filter((w) => w.status === 'reviewed').length;
    autoTable(doc, { ...tableStyle, startY: y, theme: 'plain', body: [
      ['Company', latin(i.company_name)], ['Domain', latin(i.domain)],
      ['Mentor', latin(d.mentor ? `${d.mentor.full_name} (${d.mentor.email})` : `${i.mentor_name} (${i.mentor_email}) - awaiting confirmation`)],
      ['Duration', `${fmtDate(i.start_date)} to ${fmtDate(i.end_date)} - ${durationLabel(i.start_date, i.end_date)}`],
      ['Weekly reports', `${d.weekly.length} submitted, ${reviewed} reviewed by mentor`],
    ], columnStyles: { 0: { fontStyle: 'bold', cellWidth: 110, textColor: MUTED } } });
    y = lastY(doc) + 22;
  } else y = paragraph(doc, 'Internship details have not been added yet.', y, { color: MUTED });

  y = heading(doc, 'Weekly progress summary', y);
  if (d.weekly.length) {
    autoTable(doc, { ...tableStyle, startY: y, head: [['Month', 'Week', 'Status', 'Submitted', 'Work completed', 'Skills learned']],
      body: d.weekly.map((w) => [w.month_no, w.week_no, WEEKLY_LABEL[w.status], fmtDate(w.submitted_at), latin(w.work_completed).slice(0, 260), latin(w.skills_learned).slice(0, 160)]),
      columnStyles: { 0: { cellWidth: 38 }, 1: { cellWidth: 34 }, 2: { cellWidth: 62 }, 3: { cellWidth: 60 }, 4: { cellWidth: 190 } } });
    y = lastY(doc) + 22;
  } else y = paragraph(doc, 'No weekly updates submitted yet.', y, { color: MUTED });

  y = heading(doc, 'Achievements & certificates', y);
  if (d.achievements.length) {
    autoTable(doc, { ...tableStyle, startY: y, head: [['Title', 'Category', 'Organisation', 'Date', 'Verification', 'Document']],
      body: d.achievements.map((a) => {
        const f = d.files.filter((x) => x.achievement_id === a.id).map((x) => x.original_name).join(', ');
        return [latin(a.title), categoryLabel(a.category), latin(a.organisation) || '-', fmtDate(a.achieved_on), VERIFY_LABEL[a.verification_status], latin(f) || '-'];
      }) });
    y = lastY(doc) + 22;
  } else y = paragraph(doc, 'No achievements recorded yet.', y, { color: MUTED });

  const skills = [...new Set(d.weekly.flatMap((w) => latin(w.skills_learned).split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean)))];
  if (skills.length) { y = heading(doc, 'Skills learned', y); y = paragraph(doc, skills.join('  |  '), y); y += 10; }

  y = heading(doc, 'Mentor feedback', y);
  const fb = d.reviews.filter((r) => r.feedback);
  if (fb.length) {
    autoTable(doc, { ...tableStyle, startY: y, head: [['Date', 'Mentor', 'About', 'Decision', 'Feedback']],
      body: fb.map((r) => {
        const w = d.weekly.find((x) => x.id === r.weekly_update_id); const a = d.achievements.find((x) => x.id === r.achievement_id);
        return [fmtDate(r.created_at), latin(d.mentorNames[r.mentor_id] ?? 'Mentor'), latin(w ? `Month ${w.month_no}, Week ${w.week_no}` : a?.title ?? ''), REVIEW_LABEL[r.status], latin(r.feedback)];
      }), columnStyles: { 4: { cellWidth: 200 } } });
    y = lastY(doc) + 22;
  } else y = paragraph(doc, 'No written feedback yet.', y, { color: MUTED });

  if (withDividerNote) paragraph(doc, withDividerNote, y, { color: MUTED, size: 9 });
}

export async function buildPortfolioPdf(d: PortfolioData): Promise<Blob> {
  const { doc, autoTable } = await newDoc();
  writePortfolio(doc, autoTable, d);
  footers(doc, `${d.profile.full_name} - Portfolio`);
  return doc.output('blob');
}

export async function buildWeeklyReportPdf(args: {
  studentName: string; roll?: string | null; company?: string; mentorName?: string;
  update: WeeklyUpdate; revisions: WeeklyRevision[]; reviews: MentorReview[]; mentorNames: Record<string, string>; files: UploadedFile[];
}): Promise<Blob> {
  const { doc, autoTable } = await newDoc();
  const u = args.update;
  band(doc, `Weekly report - Month ${u.month_no}, Week ${u.week_no}`, `${args.studentName}${args.roll ? ` | Roll ${args.roll}` : ''}${args.company ? ` | ${args.company}` : ''}`);
  let y = 124;
  autoTable(doc, { ...tableStyle, startY: y, theme: 'plain', body: [
    ['Status', WEEKLY_LABEL[u.status]], ['Submitted', fmtDateTime(u.submitted_at)], ['Submission number', String(u.revision_no)],
  ], columnStyles: { 0: { fontStyle: 'bold', cellWidth: 120, textColor: MUTED } } });
  y = lastY(doc) + 20;
  for (const [label, text] of [['Work completed', u.work_completed], ['Tasks performed', u.tasks_performed], ['Skills learned', u.skills_learned], ['Challenges faced', u.challenges]] as const) {
    y = heading(doc, label, y); y = paragraph(doc, text || 'Nothing entered.', y) + 8;
  }
  if (args.files.length) {
    y = heading(doc, 'Attached documents', y);
    y = paragraph(doc, args.files.map((f) => `* ${f.original_name} (${f.kind === 'certificate' ? 'certificate' : 'supporting document'})`).join('\n'), y);
  }
  if (args.reviews.length) {
    y = heading(doc, 'Mentor review history', y);
    autoTable(doc, { ...tableStyle, startY: y, head: [['Date', 'Mentor', 'Decision', 'Submission', 'Feedback']],
      body: args.reviews.map((r) => [fmtDateTime(r.created_at), latin(args.mentorNames[r.mentor_id] ?? 'Mentor'), REVIEW_LABEL[r.status], r.revision_no ?? '-', latin(r.feedback) || '-']) });
    y = lastY(doc) + 20;
  }
  if (args.revisions.length > 1) {
    y = heading(doc, 'Earlier submissions', y);
    for (const r of args.revisions.slice(0, -1)) {
      y = paragraph(doc, `Submission ${r.revision_no} - ${fmtDateTime(r.submitted_at)}`, y, { color: MUTED, size: 9 });
      y = paragraph(doc, r.work_completed, y, { indent: 10 }) + 4;
    }
  }
  footers(doc, `Weekly report M${u.month_no}W${u.week_no}`);
  return doc.output('blob');
}

/* ---------- image / PDF helpers (pdf-lib) ---------- */
export async function imageToPdfBytes(bytes: Uint8Array, mime: string, caption?: string): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const img = mime === 'image/png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  const [W, H] = [595.28, 841.89]; const m = 36; const top = caption ? 64 : m;
  const page = pdf.addPage([W, H]);
  const scale = Math.min((W - 2 * m) / img.width, (H - top - m) / img.height, 1.6);
  const w = img.width * scale; const h = img.height * scale;
  if (caption) {
    const font = await pdf.embedFont(StandardFonts.HelveticaBold);
    page.drawText(latin(caption).slice(0, 90), { x: m, y: H - 40, size: 12, font, color: rgb(0.17, 0.16, 0.36) });
  }
  page.drawImage(img, { x: (W - w) / 2, y: H - top - h, width: w, height: h });
  return pdf.save();
}

/** Genuine PDF for any stored file: PDFs pass through, images are embedded in a new PDF (never just renamed). */
export async function fileAsPdfBytes(f: UploadedFile, caption?: string): Promise<Uint8Array> {
  const bytes = await fetchBytes(f);
  return f.mime_type === 'application/pdf' ? bytes : imageToPdfBytes(bytes, f.mime_type, caption);
}

export async function fileAsPdfBlob(f: UploadedFile): Promise<Blob> {
  const b = await fileAsPdfBytes(f, f.original_name);
  return new Blob([b as BlobPart], { type: 'application/pdf' });
}
export const pdfName = (f: UploadedFile) => f.original_name.replace(/\.(png|jpe?g|pdf)$/i, '') + '.pdf';

/** Portfolio summary followed by every uploaded document (originals merged in, images converted). */
export async function buildConsolidatedReport(d: PortfolioData, onProgress?: (m: string) => void): Promise<{ blob: Blob; skipped: string[] }> {
  const { doc, autoTable } = await newDoc();
  writePortfolio(doc, autoTable, d);
  footers(doc, `${d.profile.full_name} - Internship report`);
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const out = await PDFDocument.load(doc.output('arraybuffer'));
  const font = await out.embedFont(StandardFonts.HelveticaBold);
  const small = await out.embedFont(StandardFonts.Helvetica);
  const skipped: string[] = [];
  const label = (f: UploadedFile) => {
    const a = d.achievements.find((x) => x.id === f.achievement_id); const w = d.weekly.find((x) => x.id === f.weekly_update_id);
    return a ? `Certificate: ${a.title}` : w ? `Month ${w.month_no}, Week ${w.week_no} - ${f.kind === 'certificate' ? 'certificate' : 'supporting document'}` : 'Internship document';
  };
  let n = 0;
  for (const f of d.files) {
    n++; onProgress?.(`Adding document ${n} of ${d.files.length}…`);
    try {
      const bytes = await fetchBytes(f);
      const src = f.mime_type === 'application/pdf'
        ? await PDFDocument.load(bytes, { ignoreEncryption: true })
        : await PDFDocument.load(await imageToPdfBytes(bytes, f.mime_type));
      const pages = await out.copyPages(src, src.getPageIndices());
      const first = pages[0];
      pages.forEach((p, i) => {
        out.addPage(p);
        if (i === 0 && first) {
          const { height } = p.getSize();
          p.drawRectangle({ x: 0, y: height - 20, width: p.getSize().width, height: 20, color: rgb(0.17, 0.16, 0.36) });
          p.drawText(latin(`${label(f)}  |  ${f.original_name}`).slice(0, 120), { x: 12, y: height - 14, size: 8, font: small, color: rgb(1, 1, 1) });
        }
      });
    } catch {
      skipped.push(f.original_name);
    }
  }
  if (skipped.length) {
    const p = out.addPage([595.28, 841.89]);
    p.drawText('Documents that could not be merged', { x: 40, y: 780, size: 14, font, color: rgb(0.17, 0.16, 0.36) });
    skipped.forEach((s, i) => p.drawText(latin(s).slice(0, 90), { x: 40, y: 750 - i * 16, size: 10, font: small }));
  }
  const bytes = await out.save();
  return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), skipped };
}

/** ZIP of every document: PDFs as uploaded, images converted into real PDFs, plus the originals. */
export async function buildDocumentsZip(d: PortfolioData, onProgress?: (m: string) => void): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const used = new Set<string>();
  const uniq = (n: string) => { let x = n; let i = 1; while (used.has(x)) x = n.replace(/(\.[^.]+)?$/, `-${++i}$1`); used.add(x); return x; };
  let n = 0;
  for (const f of d.files) {
    n++; onProgress?.(`Packing ${n} of ${d.files.length}…`);
    const bytes = await fetchBytes(f);
    const folder = f.achievement_id ? 'achievements' : f.weekly_update_id ? 'weekly-reports' : 'internship';
    if (f.mime_type === 'application/pdf') {
      zip.file(uniq(`${folder}/${f.original_name}`), bytes);
    } else {
      zip.file(uniq(`${folder}/${pdfName(f)}`), await imageToPdfBytes(bytes, f.mime_type, f.original_name));
      zip.file(uniq(`${folder}/original/${f.original_name}`), bytes);
    }
  }
  return zip.generateAsync({ type: 'blob' });
}

/** Generic table → PDF (admin/mentor reports). */
export async function buildTablePdf(title: string, subtitle: string, head: string[], body: (string | number)[][]): Promise<Blob> {
  const { doc, autoTable } = await newDoc('l');
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BRAND); doc.rect(0, 0, w, 70, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(COLLEGE.toUpperCase(), 40, 28);
  doc.setFontSize(18); doc.text(latin(title), 40, 52);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(latin(subtitle), w - 40, 52, { align: 'right' });
  autoTable(doc, { ...tableStyle, startY: 90, head: [head], body: body.map((r) => r.map((c) => latin(String(c ?? '')))), styles: { ...tableStyle.styles, fontSize: 8.5, cellPadding: 5 } });
  footers(doc, title);
  return doc.output('blob');
}

export type { Achievement };
