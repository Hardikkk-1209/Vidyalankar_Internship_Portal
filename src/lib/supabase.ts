import { createClient } from '@supabase/supabase-js';
import type { PostgrestError } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const SUPABASE_URL = (url || "").replace(/\/$/, "");
export const SUPABASE_ANON_KEY = anon || "";
export const isConfigured = Boolean(url && anon && /^https?:\/\//.test(url));

// Only the public anon key is ever used in the browser. All privileged work happens in
// SECURITY DEFINER database functions that re-check the caller's role.
export const supabase = createClient(
  isConfigured ? (url as string) : 'http://localhost:54321',
  isConfigured ? (anon as string) : 'not-configured',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);

export const STUDENT_DOMAIN = ((import.meta.env.VITE_STUDENT_EMAIL_DOMAIN as string | undefined) || 'vit.edu.in').toLowerCase();
export const MENTOR_DOMAINS = (((import.meta.env.VITE_MENTOR_EMAIL_DOMAINS as string | undefined) || STUDENT_DOMAIN))
  .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

type Result<T> = PromiseLike<{ data: T | null; error: PostgrestError | { message: string } | null }>;

/** Turn raw backend errors into messages a non-technical person can act on. */
export function friendlyError(e: unknown): string {
  const msg = typeof e === 'string' ? e : (e as { message?: string })?.message || 'Something went wrong';
  const m = msg.toLowerCase();
  if (m.includes('database error saving new user'))
    return `That email address can't be registered. Students and mentors must use their official @${STUDENT_DOMAIN} email.`;
  if (m.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (m.includes('email not confirmed')) return 'This account is not confirmed yet. Ask the administrator to confirm it, or register again with a fresh account.';
  if (m.includes('user already registered')) return 'An account with this email already exists. Try logging in instead.';
  if (m.includes('token has expired') || m.includes('otp_expired') || m.includes('invalid or has expired'))
    return 'That code is invalid or has expired. Request a new one.';
  if (m.includes('email rate limit')) return 'The portal has sent too many verification emails in the last hour. Please try again a little later — if this keeps happening, tell the portal administrator to connect an email service.';
  if (m.includes('rate limit') || m.includes('only request this after')) return 'Too many attempts. Please wait a minute and try again.';
  if (m.includes('signups not allowed') || m.includes('user not found') || m.includes('not allowed for otp'))
    return 'No account found for this email. Check the address or register first.';
  if (m.includes('weekly_unique_slot')) return 'This week already has a submission.';
  if (m.includes('row-level security') || m.includes('permission denied')) return "You don't have permission to do that.";
  if (m.includes('failed to fetch') || m.includes('networkerror')) return 'Network problem — check your connection and try again.';
  if (m.includes('duplicate key')) return 'That record already exists.';
  if (m.includes('mime') || m.includes('file type')) return 'Only PDF, JPG and PNG files are allowed.';
  if (m.includes('payload too large') || m.includes('exceeded the maximum')) return 'That file is too large (max 10 MB).';
  return msg;
}

export async function q<T>(p: Result<T>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(friendlyError(error));
  return data as T;
}

/** Fetch every row of a query, paging past PostgREST's default 1000-row cap. */
export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
  page = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await build(from, from + page - 1);
    if (error) throw new Error(friendlyError(error));
    out.push(...(data ?? []));
    if (!data || data.length < page) break;
  }
  return out;
}

export function isCollegeEmail(email: string, domains: string[] = [STUDENT_DOMAIN]): boolean {
  const m = email.trim().toLowerCase().match(/^[^\s@]+@([^\s@]+\.[^\s@]+)$/);
  return !!m && domains.includes(m[1]);
}
