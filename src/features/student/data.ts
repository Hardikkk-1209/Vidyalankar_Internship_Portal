import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchAll, q, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Achievement, Department, FacultyOption, Internship, MentorAssignment, MentorReview, Profile, UploadedFile, WeeklyUpdate } from '@/lib/types';

export function useUid() {
  const { profile } = useAuth();
  return profile!.id;
}

export function useInternship() {
  const uid = useUid();
  return useQuery({
    queryKey: ['internship', uid],
    queryFn: () => q(supabase.from('student_internships').select('*').eq('student_id', uid).maybeSingle()) as Promise<Internship | null>,
  });
}

export interface MentorInfo { assignment: MentorAssignment | null; mentor: Pick<Profile, 'id' | 'full_name' | 'email' | 'department'> | null }
export function useMentor() {
  const uid = useUid();
  return useQuery({
    queryKey: ['my-mentor', uid],
    queryFn: async (): Promise<MentorInfo> => {
      const assignment = (await q(supabase.from('mentor_assignments').select('*').eq('student_id', uid).in('status', ['active', 'pending']).maybeSingle())) as MentorAssignment | null;
      let mentor: MentorInfo['mentor'] = null;
      if (assignment?.mentor_id) mentor = (await q(supabase.from('profiles').select('id, full_name, email, department').eq('id', assignment.mentor_id).maybeSingle())) as MentorInfo['mentor'];
      return { assignment, mentor };
    },
  });
}

export function useWeekly() {
  const uid = useUid();
  return useQuery({
    queryKey: ['weekly', uid],
    queryFn: () => fetchAll<WeeklyUpdate>((a, b) => supabase.from('weekly_updates').select('*').eq('student_id', uid).order('month_no').order('week_no').range(a, b)),
  });
}

export function useAchievements() {
  const uid = useUid();
  return useQuery({
    queryKey: ['achievements', uid],
    queryFn: () => fetchAll<Achievement>((a, b) => supabase.from('achievements').select('*').eq('student_id', uid).order('achieved_on', { ascending: false }).range(a, b)),
  });
}

export function useMyFiles() {
  const uid = useUid();
  return useQuery({
    queryKey: ['files', uid],
    queryFn: () => fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').eq('owner_id', uid).order('created_at').range(a, b)),
  });
}

export type ReviewWithMentor = MentorReview & { mentor: { full_name: string } | null };
export function useMyReviews() {
  const uid = useUid();
  return useQuery({
    queryKey: ['reviews', uid],
    queryFn: () => fetchAll<ReviewWithMentor>((a, b) => supabase.from('mentor_reviews').select('*, mentor:profiles!mentor_reviews_mentor_id_fkey(full_name)').eq('student_id', uid).order('created_at', { ascending: false }).range(a, b)) as Promise<ReviewWithMentor[]>,
  });
}

export function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: string[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useDepartments() {
  return useQuery({
    queryKey: ['departments'], staleTime: 5 * 60_000,
    queryFn: () => q(supabase.from('departments').select('*').order('sort_order')) as Promise<Department[]>,
  });
}

/** Faculty of one department (plus an already-assigned faculty member, if any). Fresh on every mount so admin edits show up. */
export function useFaculty(department: string, keepId?: string | null) {
  return useQuery({
    queryKey: ['faculty-options', department, keepId ?? null],
    enabled: !!department, staleTime: 0, refetchOnMount: 'always',
    queryFn: async () => {
      const f = supabase.from('faculty_options').select('*');
      const rows = (await q(keepId ? f.or(`department_code.eq.${department},id.eq.${keepId}`).order('full_name') : f.eq('department_code', department).order('full_name'))) as FacultyOption[];
      return rows;
    },
  });
}
