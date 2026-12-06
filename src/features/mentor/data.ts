import { useQuery } from '@tanstack/react-query';
import { fetchAll, supabase } from '@/lib/supabase';
import type { StudentRow, WeeklyUpdate, Achievement } from '@/lib/types';

/** Students visible to this mentor (RLS limits the view to the mentor's active assignments). */
export function useMyStudents() {
  return useQuery({
    queryKey: ['mentor-students'],
    queryFn: () => fetchAll<StudentRow>((a, b) => supabase.from('student_directory').select('*').order('full_name').range(a, b)),
  });
}

export type SubmissionRow = WeeklyUpdate & { student: { full_name: string; roll_number: string | null; branch: string | null } | null };
export function useSubmissions(status: 'pending_review' | 'reviewed' | 'needs_revision' | 'all' = 'all') {
  return useQuery({
    queryKey: ['mentor-submissions', status],
    queryFn: () => fetchAll<SubmissionRow>((a, b) => {
      let q = supabase.from('weekly_updates').select('*, student:profiles!weekly_student_fk(full_name, roll_number, branch)').neq('status', 'draft').order('submitted_at', { ascending: false });
      if (status !== 'all') q = q.eq('status', status);
      return q.range(a, b);
    }) as Promise<SubmissionRow[]>,
  });
}

export type AchievementRow = Achievement & { student: { full_name: string; roll_number: string | null } | null };
export function useStudentAchievements() {
  return useQuery({
    queryKey: ['mentor-achievements'],
    queryFn: () => fetchAll<AchievementRow>((a, b) => supabase.from('achievements').select('*, student:profiles!achievements_student_id_fkey(full_name, roll_number)').order('created_at', { ascending: false }).range(a, b)) as Promise<AchievementRow[]>,
  });
}
