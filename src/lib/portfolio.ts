import { fetchAll, q, supabase } from './supabase';
import type { Achievement, Internship, MentorReview, Profile, UploadedFile, WeeklyRevision, WeeklyUpdate } from './types';

export interface PortfolioData {
  profile: Profile;
  internship: Internship | null;
  mentor: { id: string; full_name: string; email: string; department: string | null } | null;
  weekly: WeeklyUpdate[];
  achievements: Achievement[];
  files: UploadedFile[];
  reviews: MentorReview[];
  mentorNames: Record<string, string>;
}

/** Everything about one student the caller is allowed to see (RLS decides — students: own, mentors: assigned, admins: all). */
export async function loadPortfolio(studentId: string): Promise<PortfolioData> {
  const [profile, internship, assignment, weekly, achievements, files, reviews] = await Promise.all([
    q(supabase.from('profiles').select('*').eq('id', studentId).single()) as Promise<Profile>,
    q(supabase.from('student_internships').select('*').eq('student_id', studentId).maybeSingle()) as Promise<Internship | null>,
    q(supabase.from('mentor_assignments').select('mentor_id').eq('student_id', studentId).eq('status', 'active').maybeSingle()) as Promise<{ mentor_id: string } | null>,
    fetchAll<WeeklyUpdate>((a, b) => supabase.from('weekly_updates').select('*').eq('student_id', studentId).neq('status', 'draft').order('month_no').order('week_no').range(a, b)),
    fetchAll<Achievement>((a, b) => supabase.from('achievements').select('*').eq('student_id', studentId).order('achieved_on', { ascending: false }).range(a, b)),
    fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').eq('owner_id', studentId).order('created_at').range(a, b)),
    fetchAll<MentorReview>((a, b) => supabase.from('mentor_reviews').select('*').eq('student_id', studentId).order('created_at').range(a, b)),
  ]);
  const ids = [...new Set([assignment?.mentor_id, ...reviews.map((r) => r.mentor_id)].filter(Boolean) as string[])];
  let people: { id: string; full_name: string; email: string; department: string | null }[] = [];
  if (ids.length) {
    const { data } = await supabase.from('profiles').select('id, full_name, email, department').in('id', ids);
    people = data ?? [];
  }
  const mentorNames: Record<string, string> = {};
  people.forEach((p) => { mentorNames[p.id] = p.full_name; });
  const mentor = assignment ? people.find((p) => p.id === assignment.mentor_id) ?? null : null;
  return { profile, internship, mentor, weekly, achievements, files: files.filter((f) => !f.weekly_update_id || weekly.some((w) => w.id === f.weekly_update_id)), reviews, mentorNames };
}

export async function loadRevisions(weeklyId: string): Promise<WeeklyRevision[]> {
  return q(supabase.from('weekly_update_revisions').select('*').eq('weekly_update_id', weeklyId).order('revision_no')) as Promise<WeeklyRevision[]>;
}
