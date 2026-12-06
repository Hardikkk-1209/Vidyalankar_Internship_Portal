import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { homeFor } from '@/lib/auth';
import type { Role } from '@/lib/types';
import { AppShell } from '@/components/layout/AppShell';
import { SkeletonCards, SkeletonList } from '@/components/ui/primitives';
import Login from '@/features/auth/Login';
import Register from '@/features/auth/Register';
import { DisabledScreen, NotFound, ProfileMissing, Splash } from '@/features/auth/Screens';
import { MentorGate } from '@/features/mentor/FacultyProfile';

const l = <T extends { default: React.ComponentType<any> }>(f: () => Promise<T>) => lazy(f);

const SOverview = l(() => import('@/features/student/Overview'));
const SInternship = l(() => import('@/features/student/Internship'));
const SWeekly = l(() => import('@/features/student/Weekly'));
const SAchievements = l(() => import('@/features/student/Achievements'));
const SPortfolio = l(() => import('@/features/student/Portfolio'));
const SFeedback = l(() => import('@/features/student/Feedback'));

const MOverview = l(() => import('@/features/mentor/Overview'));
const MStudents = l(() => import('@/features/mentor/Students'));
const MStudentDetail = l(() => import('@/features/mentor/StudentDetail'));
const MSubmissions = l(() => import('@/features/mentor/Submissions'));
const MReview = l(() => import('@/features/mentor/ReviewPage'));
const MCertificates = l(() => import('@/features/mentor/Certificates'));

const AOverview = l(() => import('@/features/admin/Overview'));
const AStudents = l(() => import('@/features/admin/Students'));
const AFaculty = l(() => import('@/features/admin/Faculty'));
const ARecords = l(() => import('@/features/admin/Records'));
const ACertificates = l(() => import('@/features/admin/Certificates'));
const AAnalytics = l(() => import('@/features/admin/Analytics'));
const AAnnouncements = l(() => import('@/features/admin/Announcements'));
const AReports = l(() => import('@/features/admin/Reports'));
const AAudit = l(() => import('@/features/admin/Audit'));
const ASettings = l(() => import('@/features/admin/Settings'));

const Announcements = l(() => import('@/features/shared/Announcements'));
const ProfilePage = l(() => import('@/features/shared/ProfilePage'));
const SettingsPage = l(() => import('@/features/shared/SettingsPage'));
const NotificationsPage = l(() => import('@/features/shared/NotificationsPage'));
const PublicPortfolio = l(() => import('@/features/shared/PublicPortfolio'));

const PageFallback = () => <div className="page"><SkeletonCards n={4} /><SkeletonList n={3} /></div>;
const S = ({ children }: { children: ReactNode }) => <Suspense fallback={<PageFallback />}>{children}</Suspense>;

/** The role always comes from the database profile (never from the browser), so editing URLs can't escalate access. */
function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { session, profile, loading } = useAuth();
  if (loading) return <Splash />;
  if (!session) return <Navigate to={role === 'student' ? '/login' : `/${role}/login`} replace />;
  if (!profile) return <ProfileMissing />;
  if (!profile.is_active) return <DisabledScreen />;
  if (profile.role !== role) return <Navigate to={homeFor(profile.role)} replace />;
  return <>{children}</>;
}

function Root() {
  const { session, profile, loading } = useAuth();
  if (loading) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return <ProfileMissing />;
  if (!profile.is_active) return <DisabledScreen />;
  return <Navigate to={homeFor(profile.role)} replace />;
}

const shared = (role: Role) => (
  <>
    <Route path="announcements" element={<S><Announcements /></S>} />
    <Route path="notifications" element={<S><NotificationsPage /></S>} />
    <Route path="profile" element={<S><ProfilePage /></S>} />
    <Route path="settings" element={<S><SettingsPage /></S>} />
  </>
);

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Root />} />
      <Route path="/login" element={<Login role="student" />} />
      <Route path="/register" element={<Register role="student" />} />
      <Route path="/mentor/login" element={<Login role="mentor" />} />
      <Route path="/mentor/register" element={<Register role="mentor" />} />
      <Route path="/admin/login" element={<Login role="admin" />} />
      <Route path="/p/:token" element={<S><PublicPortfolio /></S>} />

      <Route path="/student" element={<RequireRole role="student"><AppShell role="student" /></RequireRole>}>
        <Route index element={<S><SOverview /></S>} />
        <Route path="internship" element={<S><SInternship /></S>} />
        <Route path="weekly" element={<S><SWeekly /></S>} />
        <Route path="achievements" element={<S><SAchievements /></S>} />
        <Route path="portfolio" element={<S><SPortfolio /></S>} />
        <Route path="feedback" element={<S><SFeedback /></S>} />
        {shared('student')}
      </Route>

      <Route path="/mentor" element={<RequireRole role="mentor"><MentorGate><AppShell role="mentor" /></MentorGate></RequireRole>}>
        <Route index element={<S><MOverview /></S>} />
        <Route path="students" element={<S><MStudents /></S>} />
        <Route path="students/:id" element={<S><MStudentDetail /></S>} />
        <Route path="pending" element={<S><MSubmissions mode="pending" /></S>} />
        <Route path="reviewed" element={<S><MSubmissions mode="reviewed" /></S>} />
        <Route path="review/:id" element={<S><MReview /></S>} />
        <Route path="certificates" element={<S><MCertificates /></S>} />
        {shared('mentor')}
      </Route>

      <Route path="/admin" element={<RequireRole role="admin"><AppShell role="admin" /></RequireRole>}>
        <Route index element={<S><AOverview /></S>} />
        <Route path="students" element={<S><AStudents /></S>} />
        <Route path="faculty" element={<S><AFaculty /></S>} />
        <Route path="records" element={<S><ARecords /></S>} />
        <Route path="certificates" element={<S><ACertificates /></S>} />
        <Route path="analytics" element={<S><AAnalytics /></S>} />
        <Route path="announcements" element={<S><AAnnouncements /></S>} />
        <Route path="reports" element={<S><AReports /></S>} />
        <Route path="audit" element={<S><AAudit /></S>} />
        <Route path="settings" element={<S><ASettings /></S>} />
        <Route path="notifications" element={<S><NotificationsPage /></S>} />
        <Route path="profile" element={<S><ProfilePage /></S>} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
