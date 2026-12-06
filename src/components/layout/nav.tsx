import type { ReactNode } from 'react';
import {
  Award, BarChart3, Bell, BookOpenCheck, Briefcase, CalendarCheck2, ClipboardCheck, ClipboardList, FileBarChart2, Folder,
  GraduationCap, History, LayoutDashboard, Megaphone, MessageSquareText, Settings, ShieldCheck, UserCircle2, Users, UserCheck, Building2,
} from 'lucide-react';
import type { Role } from '@/lib/types';

export interface NavItem { to: string; label: string; icon: ReactNode; end?: boolean; badge?: string }
const i = (C: typeof Award) => <C size={20} strokeWidth={2} />;

export const NAV: Record<Role, NavItem[]> = {
  student: [
    { to: '/student', label: 'Overview', icon: i(LayoutDashboard), end: true },
    { to: '/student/internship', label: 'My Internship', icon: i(Briefcase) },
    { to: '/student/weekly', label: 'Weekly Updates', icon: i(CalendarCheck2), badge: 'revision' },
    { to: '/student/achievements', label: 'Certificates & Achievements', icon: i(Award) },
    { to: '/student/portfolio', label: 'My Portfolio', icon: i(Folder) },
    { to: '/student/feedback', label: 'Mentor Feedback', icon: i(MessageSquareText) },
    { to: '/student/announcements', label: 'Announcements', icon: i(Megaphone) },
    { to: '/student/profile', label: 'My Profile', icon: i(UserCircle2) },
    { to: '/student/settings', label: 'Settings', icon: i(Settings) },
  ],
  mentor: [
    { to: '/mentor', label: 'Overview', icon: i(LayoutDashboard), end: true },
    { to: '/mentor/students', label: 'My Students', icon: i(Users) },
    { to: '/mentor/pending', label: 'Pending Reviews', icon: i(ClipboardList), badge: 'pending' },
    { to: '/mentor/reviewed', label: 'Reviewed Submissions', icon: i(ClipboardCheck) },
    { to: '/mentor/certificates', label: 'Certificates', icon: i(Award), badge: 'certs' },
    { to: '/mentor/announcements', label: 'Announcements', icon: i(Megaphone) },
    { to: '/mentor/profile', label: 'My Profile', icon: i(UserCircle2) },
    { to: '/mentor/settings', label: 'Settings', icon: i(Settings) },
  ],
  admin: [
    { to: '/admin', label: 'Overview', icon: i(LayoutDashboard), end: true },
    { to: '/admin/students', label: 'Students', icon: i(GraduationCap) },
    { to: '/admin/faculty', label: 'Faculty', icon: i(Users) },
    { to: '/admin/records', label: 'Internship Records', icon: i(Building2) },
    { to: '/admin/certificates', label: 'Certificates', icon: i(BookOpenCheck) },
    { to: '/admin/analytics', label: 'Analytics', icon: i(BarChart3) },
    { to: '/admin/announcements', label: 'Announcements', icon: i(Megaphone) },
    { to: '/admin/reports', label: 'Reports', icon: i(FileBarChart2) },
    { to: '/admin/audit', label: 'Audit Logs', icon: i(History) },
    { to: '/admin/settings', label: 'Settings', icon: i(ShieldCheck) },
  ],
};

export const NOTIF_ICON: Record<string, ReactNode> = {
  weekly_reviewed: <ClipboardCheck size={17} />, revision_requested: <ClipboardList size={17} />, announcement: <Megaphone size={17} />,
  deadline_reminder: <CalendarCheck2 size={17} />, weekly_submitted: <CalendarCheck2 size={17} />, weekly_resubmitted: <CalendarCheck2 size={17} />,
  achievement_verified: <Award size={17} />, achievement_rejected: <Award size={17} />, achievement_clarification: <Award size={17} />,
  achievement_submitted: <Award size={17} />, achievement_resubmitted: <Award size={17} />, mentor_registered: <UserCheck size={17} />,
  assignment_pending: <Users size={17} />, student_assigned: <Users size={17} />, mentor_assigned: <Users size={17} />, mentor_review: <UserCheck size={17} />,
};
export const DEFAULT_NOTIF_ICON = <Bell size={17} />;
