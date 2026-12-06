export type Role = 'student' | 'mentor' | 'admin';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type WeeklyStatus = 'draft' | 'pending_review' | 'reviewed' | 'needs_revision';
export type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'clarification';
export type ReviewStatus = 'reviewed' | 'needs_revision' | 'verified' | 'rejected' | 'clarification';
export type Category =
  | 'internship_completion' | 'online_course' | 'workshop' | 'hackathon' | 'competition'
  | 'research_publication' | 'technical_project' | 'extracurricular' | 'other';
export type Bucket = 'student-certificates' | 'weekly-submissions' | 'achievement-documents';

export interface Profile {
  id: string;
  role: Role;
  email: string;
  full_name: string;
  branch: string | null;
  roll_number: string | null;
  department: string | null;
  faculty_id: string | null;
  phone: string | null;
  approval_status: ApprovalStatus;
  approval_note: string | null;
  is_active: boolean;
  internship_profile_completed: boolean;
  portfolio_shared: boolean;
  portfolio_token: string | null;
  notification_prefs: { email_reminders?: boolean };
  created_at: string;
}

export interface Internship {
  id: string;
  student_id: string;
  company_name: string;
  domain: string;
  mentor_name: string;
  mentor_email: string;
  start_date: string;
  end_date: string;
  department_code: string | null;
  faculty_id: string | null;
  months_added: number;
  created_at: string;
}

export interface Department { code: string; name: string; sort_order: number }
/** What students may see of a faculty record (no e-mail / login linkage). */
export interface FacultyOption {
  id: string; full_name: string; department_code: string; designation: string | null;
  is_available: boolean; availability_note: string | null;
}
/** Full record, readable by admins only. */
export interface Faculty extends FacultyOption {
  email: string | null; profile_id: string | null; is_archived: boolean; created_at: string; updated_at: string;
}

export interface MentorAssignment {
  id: string;
  student_id: string;
  mentor_id: string | null;
  requested_mentor_email: string | null;
  requested_mentor_name: string | null;
  status: 'active' | 'pending' | 'ended';
  source: 'auto' | 'admin';
  created_at: string;
  ended_at: string | null;
}

export interface WeeklyUpdate {
  id: string;
  internship_id: string;
  student_id: string;
  month_no: number;
  week_no: number;
  work_completed: string;
  tasks_performed: string;
  skills_learned: string;
  challenges: string;
  status: WeeklyStatus;
  revision_no: number;
  late: boolean;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeeklyRevision {
  id: string;
  weekly_update_id: string;
  revision_no: number;
  work_completed: string;
  tasks_performed: string;
  skills_learned: string;
  challenges: string;
  submitted_at: string;
}

export interface Achievement {
  id: string;
  student_id: string;
  title: string;
  category: Category;
  organisation: string;
  achieved_on: string;
  description: string;
  verification_status: VerificationStatus;
  created_at: string;
  updated_at: string;
}

export interface UploadedFile {
  id: string;
  owner_id: string;
  bucket: Bucket;
  path: string;
  original_name: string;
  mime_type: 'application/pdf' | 'image/jpeg' | 'image/png';
  size_bytes: number;
  kind: 'supporting' | 'certificate' | 'achievement' | 'internship_doc' | 'offer_letter';
  weekly_update_id: string | null;
  achievement_id: string | null;
  internship_id: string | null;
  created_at: string;
}

export interface MentorReview {
  id: string;
  mentor_id: string;
  student_id: string;
  weekly_update_id: string | null;
  achievement_id: string | null;
  revision_no: number | null;
  status: ReviewStatus;
  feedback: string | null;
  created_at: string;
}

export interface Announcement {
  id: string;
  author_id: string;
  title: string;
  body: string;
  audience: 'everyone' | 'students' | 'mentors' | 'branches' | 'domains';
  target_branches: string[];
  target_domains: string[];
  published_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface StudentRow {
  student_id: string;
  email: string;
  full_name: string;
  branch: string | null;
  roll_number: string | null;
  is_active: boolean;
  internship_profile_completed: boolean;
  registered_at: string;
  internship_id: string | null;
  company_name: string | null;
  domain: string | null;
  start_date: string | null;
  end_date: string | null;
  requested_mentor_name: string | null;
  requested_mentor_email: string | null;
  academic_year: string | null;
  internship_status: 'upcoming' | 'active' | 'completed' | null;
  weeks_total: number | null;
  assignment_status: 'active' | 'pending' | null;
  mentor_id: string | null;
  mentor_name: string | null;
  mentor_email: string | null;
  weeks_submitted: number;
  weeks_reviewed: number;
  pending_reviews: number;
  needs_revision: number;
  overdue: number;
  department_code: string | null;
  faculty_id: string | null;
  faculty_name: string | null;
  faculty_available: boolean | null;
  faculty_archived: boolean | null;
}
