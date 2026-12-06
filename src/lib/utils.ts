import { addDays, differenceInCalendarDays, format, formatDistanceToNowStrict, isValid, parseISO, startOfDay } from 'date-fns';
import type { Category, VerificationStatus, WeeklyStatus } from './types';

export const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ');

/* ---------- dates ---------- */
export const toDate = (s: string | Date) => (s instanceof Date ? s : parseISO(s));
export const fmtDate = (s?: string | Date | null) => (s && isValid(toDate(s)) ? format(toDate(s), 'd MMM yyyy') : '—');
export const fmtShort = (s?: string | Date | null) => (s && isValid(toDate(s)) ? format(toDate(s), 'd MMM') : '—');
export const fmtDateTime = (s?: string | null) => (s && isValid(toDate(s)) ? format(toDate(s), 'd MMM yyyy, h:mm a') : '—');
export const ago = (s: string) => `${formatDistanceToNowStrict(toDate(s), { addSuffix: true })}`;
export const isoDay = (d: Date) => format(d, 'yyyy-MM-dd');
export const today = () => startOfDay(new Date());

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/* ---------- internship timeline (mirrors the SQL view/function logic) ---------- */
export interface Slot { idx: number; month: number; week: number; optional?: boolean }
export const REQUIRED_WEEKS = 4;
export const WEEKS_PER_MONTH = 6; // weeks 5 and 6 are optional extras

export function durationDays(start: string, end: string) {
  return differenceInCalendarDays(toDate(end), toDate(start)) + 1;
}
/** Suggested number of months for an internship (round(days / 30), minimum 1). */
export function monthsFor(start: string, end: string) {
  return Math.max(1, Math.round(durationDays(start, end) / 30));
}
/** Every month the student has added. Weeks 1–4 are the regular slots; with `withOptional`, weeks 5–6 (optional extras) are included. Nothing is date-locked. */
export function buildSlots(months: number, withOptional = false): Slot[] {
  const per = withOptional ? WEEKS_PER_MONTH : REQUIRED_WEEKS;
  return Array.from({ length: Math.max(0, months) * per }, (_, i) => { const week = (i % per) + 1; return { idx: i + 1, month: Math.floor(i / per) + 1, week, optional: week > REQUIRED_WEEKS }; });
}
export const slotKey = (m: number, w: number) => `${m}-${w}`;
export function internshipPhase(start: string, end: string): 'upcoming' | 'active' | 'completed' {
  const t = today();
  if (t < toDate(start)) return 'upcoming';
  if (t > toDate(end)) return 'completed';
  return 'active';
}
export function progressPct(start: string, end: string) {
  const total = differenceInCalendarDays(toDate(end), toDate(start)) + 1;
  const done = differenceInCalendarDays(today(), toDate(start)) + 1;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}
export function durationLabel(start: string, end: string) {
  const d = durationDays(start, end);
  const w = Math.round(d / 7);
  return d >= 60 ? `${Math.round(d / 30)} months (${d} days)` : `${w} week${w === 1 ? '' : 's'} (${d} days)`;
}

/* ---------- labels ---------- */
export const WEEKLY_LABEL: Record<WeeklyStatus, string> = {
  draft: 'Draft', pending_review: 'Pending Review', reviewed: 'Reviewed', needs_revision: 'Needs Revision',
};
export const WEEKLY_TONE: Record<WeeklyStatus, string> = {
  draft: 'b-brand', pending_review: 'b-info', reviewed: 'b-ok', needs_revision: 'b-warn',
};
export const VERIFY_LABEL: Record<VerificationStatus, string> = {
  pending: 'Awaiting verification', verified: 'Verified', rejected: 'Rejected', clarification: 'Clarification requested',
};
export const VERIFY_TONE: Record<VerificationStatus, string> = {
  pending: 'b-info', verified: 'b-ok', rejected: 'b-bad', clarification: 'b-warn',
};
export const REVIEW_LABEL: Record<string, string> = {
  reviewed: 'Reviewed', needs_revision: 'Revision requested', verified: 'Verified', rejected: 'Rejected', clarification: 'Clarification requested',
};
export const REVIEW_TONE: Record<string, string> = {
  reviewed: 'b-ok', needs_revision: 'b-warn', verified: 'b-ok', rejected: 'b-bad', clarification: 'b-warn',
};
export const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'internship_completion', label: 'Internship completion' },
  { value: 'online_course', label: 'Online course' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'hackathon', label: 'Hackathon' },
  { value: 'competition', label: 'Competition' },
  { value: 'research_publication', label: 'Research publication' },
  { value: 'technical_project', label: 'Technical project' },
  { value: 'extracurricular', label: 'Extracurricular' },
  { value: 'other', label: 'Other' },
];
export const categoryLabel = (c: string) => CATEGORIES.find((x) => x.value === c)?.label ?? c;
export const INTERNSHIP_LABEL = { upcoming: 'Upcoming', active: 'In progress', completed: 'Completed' } as const;
export const INTERNSHIP_TONE = { upcoming: 'b-info', active: 'b-ok', completed: 'b-brand' } as const;

/* ---------- misc ---------- */
export function initials(name?: string | null) {
  const p = (name || '?').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
export function tone(id?: string | null) {
  let h = 0; for (const c of id || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `av-${h % 6}`;
}
export function fileSize(n: number) {
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}
/** Make a user-typed search term safe inside a PostgREST `.or()` ilike filter. */
export function safeTerm(t: string) {
  return t.trim().replace(/[%,()*\\:]/g, ' ').replace(/\s+/g, ' ');
}
export function norm(s?: string | null) { return (s ?? '').trim().toLowerCase(); }
export function titleCase(s?: string | null) {
  return (s ?? '').trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
export function uniqBy<T>(rows: T[], key: (t: T) => string | null | undefined) {
  const m = new Map<string, string>();
  rows.forEach((r) => { const k = key(r); if (k && k.trim()) { const n = norm(k); if (!m.has(n)) m.set(n, titleCase(k)); } });
  return [...m.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}
export function plural(n: number, w: string) { return `${n} ${w}${n === 1 ? '' : 's'}`; }
