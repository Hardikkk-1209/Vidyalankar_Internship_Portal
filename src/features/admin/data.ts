import { useQuery } from '@tanstack/react-query';
import { fetchAll, q, supabase } from '@/lib/supabase';
import type { AuditLog, Faculty, MentorAssignment, Profile, StudentRow } from '@/lib/types';

/** Every student with internship + progress (admin RLS exposes the whole directory). */
export const useDirectory = () => useQuery({
  queryKey: ['admin-directory'],
  queryFn: () => fetchAll<StudentRow>((a, b) => supabase.from('student_directory').select('*').order('full_name').range(a, b)),
});

export const useMentorProfiles = () => useQuery({
  queryKey: ['admin-mentors'],
  queryFn: () => fetchAll<Profile>((a, b) => supabase.from('profiles').select('*').eq('role', 'mentor').order('created_at', { ascending: false }).range(a, b)),
});

export const usePendingAssignments = () => useQuery({
  queryKey: ['admin-pending-assignments'],
  queryFn: () => fetchAll<MentorAssignment>((a, b) => supabase.from('mentor_assignments').select('*').eq('status', 'pending').order('created_at').range(a, b)),
});

export type Overview = {
  students: number; mentors: number; pending_mentors: number; pending_assignments: number;
  active_internships: number; completed_internships: number; upcoming_internships: number;
  achievements: number; certificates: number; pending_reviews: number;
  submissions_trend: { label: string; value: number }[];
};
export const useOverview = () => useQuery({
  queryKey: ['admin-overview'],
  queryFn: async () => { const { data, error } = await supabase.rpc('admin_overview'); if (error) throw error; return data as Overview; },
});

export const useAudit = (limit = 200) => useQuery({
  queryKey: ['admin-audit', limit],
  queryFn: async () => {
    const logs = (await q(supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit))) as AuditLog[];
    const ids = [...new Set(logs.map((l) => l.actor_id).filter(Boolean))] as string[];
    const names: Record<string, string> = {};
    if (ids.length) {
      const ps = (await q(supabase.from('profiles').select('id, full_name, email').in('id', ids))) as Pick<Profile, 'id' | 'full_name' | 'email'>[];
      ps.forEach((p) => { names[p.id] = p.full_name || p.email; });
    }
    return { logs, names };
  },
});

export const actionLabel = (a: string) => a.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Every faculty record, archived ones included (admin-only table). */
export const useAdminFaculty = () => useQuery({
  queryKey: ['admin-faculty'],
  queryFn: () => fetchAll<Faculty>((a, b) => supabase.from('faculty').select('*').order('department_code').order('full_name').range(a, b)),
});

/** Query keys that go stale whenever faculty or assignments change. */
export const FACULTY_KEYS = ['admin-faculty', 'admin-directory', 'admin-overview', 'admin-pending-assignments', 'admin-audit', 'admin-mentors', 'faculty', 'faculty-options'];
