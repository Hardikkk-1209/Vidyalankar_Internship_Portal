import { friendlyError, isCollegeEmail, supabase, MENTOR_DOMAINS, STUDENT_DOMAIN } from './supabase';
import type { Role } from './types';

const clean = (e: string) => e.trim().toLowerCase();
const fail = (e: { message: string } | null) => { if (e) throw new Error(friendlyError(e)); };

export function assertCollegeEmail(email: string, role: Role) {
  if (role === 'student' && !isCollegeEmail(email, [STUDENT_DOMAIN]))
    throw new Error(`Students must use their official @${STUDENT_DOMAIN} email address.`);
  if (role === 'mentor' && !isCollegeEmail(email, MENTOR_DOMAINS))
    throw new Error(`Mentors must use their official college email (@${MENTOR_DOMAINS.join(', @')}).`);
}

export async function registerWithPassword(a: {
  email: string; password: string; role: 'student' | 'mentor'; fullName: string; department?: string; facultyId?: string;
}) {
  const email = clean(a.email);
  assertCollegeEmail(email, a.role);
  const { data, error } = await supabase.auth.signUp({
    email, password: a.password,
    options: {
      data: { role: a.role, full_name: a.fullName.trim(), department: a.department?.trim() || undefined, faculty_id: a.facultyId?.trim() || undefined },
    },
  });
  fail(error);
  // E-mail confirmation is switched OFF in Supabase for now, so a session is returned straight away.
  // If there is none, confirmation is still ON in the project settings.
  if (!data.session) throw new Error('Your account was created, but Supabase still requires e-mail confirmation. Ask the administrator to switch off “Confirm email” (Authentication → Sign In / Providers → Email).');
}

export async function loginWithPassword(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: clean(email), password });
  fail(error);
}

/** Change the signed-in user's password (used on the Settings page). */
export async function setNewPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  fail(error);
}

export function passwordIssue(p: string): string | null {
  if (p.length < 8) return 'Use at least 8 characters.';
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) return 'Include at least one letter and one number.';
  return null;
}

export const homeFor = (role: Role | undefined) => (role === 'admin' ? '/admin' : role === 'mentor' ? '/mentor' : role === 'student' ? '/student' : '/login');
