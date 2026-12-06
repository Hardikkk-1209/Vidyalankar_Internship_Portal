-- Database tests: triggers, RLS isolation, RPC workflows, storage policies.
-- Run via `npm run test:db`. Each check prints PASS/FAIL; any FAIL aborts with an error at the end.

create schema t;
create table t.results (n serial, name text, ok boolean);
create function t.expect(p_name text, p_ok boolean) returns void
  language plpgsql security definer as $$
begin insert into t.results (name, ok) values (p_name, coalesce(p_ok, false)); end $$;
-- run a statement as the CURRENT role; true when it raises an error
create function t.fails(p_sql text) returns boolean language plpgsql as $$
begin execute p_sql; return false; exception when others then return true; end $$;
create function t.count(p_sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute p_sql into n; return n; end $$;
create function t.val(p_sql text) returns text language plpgsql as $$
declare v text; begin execute p_sql into v; return v; end $$;
create function t.as_user(p_id uuid) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', coalesce(p_id::text, ''), false) $$;
create function t.fid(p text) returns uuid language sql security definer as
  $$ select id from public.faculty where full_name = p and not is_archived $$;
grant usage on schema t to authenticated, anon;
grant execute on all functions in schema t to authenticated, anon;

-- fixed identities
--  a1 student Asha, a2 student Ravi, a3 student Neha, b1 mentor Mehta, b2 mentor Shah, c1 admin
\set a1 '00000000-0000-0000-0000-0000000000a1'
\set a2 '00000000-0000-0000-0000-0000000000a2'
\set a3 '00000000-0000-0000-0000-0000000000a3'
\set b1 '00000000-0000-0000-0000-0000000000b1'
\set b2 '00000000-0000-0000-0000-0000000000b2'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set x1 '00000000-0000-0000-0000-0000000000f1'

-- =====================================================================
-- 1. Sign-up rules (as the auth system / postgres)
-- =====================================================================
select public.bootstrap_first_admin('boss@vit.edu.in');
insert into auth.users (id, email, raw_user_meta_data) values
  (:'c1', 'boss@vit.edu.in',          '{}'),
  (:'a1', 'asha.rao24@vit.edu.in',    '{"role":"student","full_name":"Asha Rao"}'),
  (:'a2', 'ravi.k24@vit.edu.in',      '{"full_name":"Ravi K"}'),
  (:'b1', 'prof.mehta@vit.edu.in',    '{"role":"mentor","full_name":"Prof Mehta","department":"Computer"}'),
  (:'b2', 'prof.shah@vit.edu.in',     '{"role":"mentor","full_name":"Prof Shah"}'),
  (:'x1', 'sneaky@vit.edu.in',        '{"role":"admin","full_name":"Sneaky"}');

select t.expect('student sign-up outside @vit.edu.in is rejected',
  t.fails($q$insert into auth.users (email) values ('someone@gmail.com')$q$));
select t.expect('mentor sign-up outside college domain is rejected',
  t.fails($q$insert into auth.users (email, raw_user_meta_data) values ('m@gmail.com', '{"role":"mentor"}')$q$));
select t.expect('client-supplied role=admin is ignored (becomes student)',
  (select role::text from public.profiles where id = :'x1') = 'student');
select t.expect('allow-listed e-mail becomes admin', (select role::text from public.profiles where id = :'c1') = 'admin');
select t.expect('mentor accounts are approved automatically',
  (select count(*) from public.profiles where role = 'mentor' and approval_status = 'approved') = 2);
select t.expect('admins are not asked to approve mentors',
  (select count(*) from public.notifications where user_id = :'c1' and type = 'mentor_registered') = 0);

-- =====================================================================
-- 2. Student profile + internship, privilege protection
-- =====================================================================
select t.as_user(:'a1');
set role authenticated;

select t.expect('student sees only own profile', t.count('select count(*) from public.profiles') = 1);
select t.expect('student cannot change own role',
  t.fails($q$update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1'$q$));
select t.expect('student cannot change own approval/active flags',
  t.fails($q$update public.profiles set is_active = true, approval_status = 'approved' where id = '00000000-0000-0000-0000-0000000000a1'$q$));
update public.profiles set full_name = 'Asha Rao', branch = 'Computer Engineering', roll_number = '0042' where id = :'a1';
select t.expect('roll number keeps leading zeros',
  (select roll_number from public.profiles where id = :'a1') = '0042');
select t.expect('student cannot insert an internship for someone else',
  t.fails($q$insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
             values ('00000000-0000-0000-0000-0000000000a2', 'X', 'Y', 'INFT', t.fid('Dr. Vidya Chitre'), current_date, current_date + 30)$q$));
select t.expect('internship end before start is rejected',
  t.fails($q$insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
             values ('00000000-0000-0000-0000-0000000000a1', 'X', 'Y', 'INFT', t.fid('Dr. Vidya Chitre'), current_date, current_date - 1)$q$));
select t.expect('student cannot create an internship without picking a faculty mentor',
  t.fails($q$insert into public.student_internships (student_id, company_name, domain, mentor_name, mentor_email, start_date, end_date)
             values ('00000000-0000-0000-0000-0000000000a1', 'X', 'Y', 'Free Text', 'free@vit.edu.in', current_date, current_date + 30)$q$));
select t.expect('student cannot pick a mentor from another department',
  t.fails($q$insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
             values ('00000000-0000-0000-0000-0000000000a1', 'X', 'Y', 'INFT', t.fid('Dr. Arun Chavan'), current_date, current_date + 30)$q$));
select t.expect('student cannot pick an unavailable faculty member',
  t.fails($q$insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
             values ('00000000-0000-0000-0000-0000000000a1', 'X', 'Y', 'EXTC', t.fid('Prof. Harshada Rajale'), current_date, current_date + 30)$q$));

insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
values (:'a1', 'Acme Robotics', 'Machine Learning', 'INFT', t.fid('Dr. Vidya Chitre'), current_date - 3, current_date + 57);

select t.expect('mentor name is filled from the faculty record',
  (select mentor_name from public.student_internships where student_id = :'a1') = 'Dr. Vidya Chitre');
select t.expect('profile branch follows the chosen department', (select branch from public.profiles where id = :'a1') = 'INFT');
select t.expect('faculty without a linked login → pending, no mentor id',
  (select status from public.mentor_assignments where student_id = :'a1') = 'pending'
  and (select mentor_id from public.mentor_assignments where student_id = :'a1') is null);
select t.expect('student cannot write assignments directly',
  t.fails($q$insert into public.mentor_assignments (student_id, mentor_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', 'active')$q$));
select t.expect('one internship per student',
  t.fails($q$insert into public.student_internships (student_id, company_name, domain, mentor_name, mentor_email, start_date, end_date)
             values ('00000000-0000-0000-0000-0000000000a1', 'Other', 'Other', 'M', 'm@vit.edu.in', current_date, current_date + 30)$q$));
select t.expect('student cannot call admin RPCs',
  t.fails($q$select public.admin_review_mentor('00000000-0000-0000-0000-0000000000b1', true, null)$q$)
  and t.fails($q$select public.admin_overview()$q$)
  and t.fails($q$select public.admin_authorize_admin('evil@vit.edu.in')$q$)
  and t.fails($q$select public.bootstrap_first_admin('a1@vit.edu.in')$q$));
select t.expect('student cannot read audit logs', t.count('select count(*) from public.audit_logs') = 0);
select t.expect('student cannot write audit logs',
  t.fails($q$insert into public.audit_logs (action, entity_type) values ('x', 'y')$q$));
reset role;

select t.expect('admins are not involved in a waiting assignment',
  (select count(*) from public.notifications where user_id = :'c1' and type = 'assignment_pending') = 0);

-- =====================================================================
-- 3. Admin approves mentors → pending assignment becomes active
-- =====================================================================
-- mentors pick themselves from the faculty list: no admin involved
select t.as_user(:'b1'); set role authenticated;
select t.expect('a mentor without a faculty profile sees the list to choose from', t.count('select count(*) from public.claimable_faculty()') >= 90);
select public.claim_my_faculty(t.fid('Dr. Vidya Chitre'));
select t.expect('my_faculty_record returns the claimed profile', (select full_name from public.my_faculty_record()) = 'Dr. Vidya Chitre');
reset role;
select t.as_user(:'b2'); set role authenticated;
select t.expect('a faculty profile cannot be claimed twice', t.fails($q$select public.claim_my_faculty(t.fid('Dr. Vidya Chitre'))$q$));
select public.claim_my_faculty(t.fid('Dr. Varsha Bhosale'));
select t.expect('claimed profiles disappear from the choice list', t.count($q$select count(*) from public.claimable_faculty() where full_name = 'Dr. Varsha Bhosale'$q$) = 0);
reset role;
select t.expect('claiming activates the waiting student automatically',
  (select mentor_id from public.mentor_assignments where student_id = :'a1' and status = 'active') = :'b1');
select t.as_user(:'a1'); set role authenticated;
select t.expect('students cannot use mentor self-service', t.fails($q$select public.claim_my_faculty(t.fid('Dr. Kanchan Dhuri'))$q$) and t.count('select count(*) from public.claimable_faculty()') = 0);
reset role;
update public.faculty set email = 'someone.else@vit.edu.in' where id = t.fid('Dr. Kanchan Dhuri');
select t.as_user(:'b2'); set role authenticated;
select t.expect('a faculty record reserved for another e-mail cannot be claimed',
  t.fails($q$select public.claim_my_faculty(t.fid('Dr. Kanchan Dhuri'))$q$));
reset role;
update public.faculty set email = null where id = t.fid('Dr. Kanchan Dhuri');
select t.as_user(:'c1');
set role authenticated;
select t.expect('admin can see all profiles', t.count('select count(*) from public.profiles') = 6);
select t.expect('claiming is written to the audit log',
  t.count($q$select count(*) from public.audit_logs where action = 'faculty.claimed'$q$) = 2);
select t.expect('admin cannot disable own account', t.fails($q$select public.admin_set_account_active('00000000-0000-0000-0000-0000000000c1', false)$q$));
reset role;

select t.as_user(:'b1');
set role authenticated;
select t.expect('mentor sees only assigned student (+ self)',
  t.count('select count(*) from public.profiles') = 2
  and t.count($q$select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'$q$) = 0);
select t.expect('mentor sees assigned internship', t.count('select count(*) from public.student_internships') = 1);
select t.expect('mentor directory limited to own students', t.count('select count(*) from public.student_directory') = 1);
select t.expect('mentor cannot edit student profiles',
  t.fails($q$update public.profiles set full_name = 'Hacked' where id = '00000000-0000-0000-0000-0000000000a1'$q$)
  or t.count($q$with u as (update public.profiles set full_name = 'Hacked' where id = '00000000-0000-0000-0000-0000000000a1' returning 1) select count(*) from u$q$) = 0);
select t.expect('mentor got a "student assigned" notification',
  t.count($q$select count(*) from public.notifications where type = 'student_assigned'$q$) = 1);
reset role;

select t.as_user(:'a1');
set role authenticated;
select t.expect('student can read assigned mentor profile', t.count('select count(*) from public.profiles') = 2);
reset role;

-- =====================================================================
-- 4. Weekly updates: drafts, submit, revision loop, history
-- =====================================================================
select t.as_user(:'a1');
set role authenticated;
insert into public.weekly_updates (internship_id, student_id, month_no, week_no, work_completed, status)
values ((select id from public.student_internships where student_id = :'a1'), :'a1', 1, 1, 'Set up the dev environment', 'draft');
select t.expect('duplicate week is rejected',
  t.fails($q$insert into public.weekly_updates (internship_id, student_id, month_no, week_no)
             values ((select id from public.student_internships where student_id = '00000000-0000-0000-0000-0000000000a1'), '00000000-0000-0000-0000-0000000000a1', 1, 1)$q$));
select t.expect('week 7 is rejected (weeks 5-6 are the optional extras)', t.fails($q$insert into public.weekly_updates (internship_id, student_id, month_no, week_no)
  values ((select id from public.student_internships where student_id = '00000000-0000-0000-0000-0000000000a1'), '00000000-0000-0000-0000-0000000000a1', 1, 7)$q$));
reset role;

select t.as_user(:'b1');
set role authenticated;
select t.expect('mentor cannot see drafts', t.count('select count(*) from public.weekly_updates') = 0);
reset role;

select t.as_user(:'a1');
set role authenticated;
select t.expect('student cannot submit an empty report',
  t.fails($q$update public.weekly_updates set status = 'pending_review', work_completed = '' where student_id = '00000000-0000-0000-0000-0000000000a1'$q$));
select t.expect('student cannot self-mark as reviewed',
  t.fails($q$update public.weekly_updates set status = 'reviewed' where student_id = '00000000-0000-0000-0000-0000000000a1'$q$));
select t.expect('student cannot self-mark as needs_revision',
  t.fails($q$update public.weekly_updates set status = 'needs_revision' where student_id = '00000000-0000-0000-0000-0000000000a1'$q$));
update public.weekly_updates set status = 'pending_review', tasks_performed = 'Docker', skills_learned = 'Python' where student_id = :'a1';
select t.expect('submission records revision 1 snapshot',
  (select revision_no from public.weekly_updates where student_id = :'a1') = 1
  and t.count('select count(*) from public.weekly_update_revisions') = 1);
select t.expect('submissions are never flagged late', not (select late from public.weekly_updates where student_id = :'a1'));
select t.expect('student cannot edit a submission under review',
  t.count($q$with u as (update public.weekly_updates set work_completed = 'changed' where student_id = '00000000-0000-0000-0000-0000000000a1' returning 1) select count(*) from u$q$) = 0);
select t.expect('student cannot call review RPC', t.fails($q$select public.review_weekly_update((select id from public.weekly_updates limit 1), 'reviewed', null)$q$));
reset role;

select t.as_user(:'b2');   -- approved mentor, NOT assigned to this student
set role authenticated;
select t.expect('unassigned mentor sees nothing', t.count('select count(*) from public.weekly_updates') = 0
  and t.count('select count(*) from public.student_internships') = 0);
select t.expect('unassigned mentor cannot review',
  t.fails($q$select public.review_weekly_update((select id from public.weekly_updates limit 1), 'reviewed', null)$q$));
reset role;

select t.expect('assigned mentor was notified of submission',
  (select count(*) from public.notifications where user_id = :'b1' and type = 'weekly_submitted') = 1);

select t.as_user(:'b1');
set role authenticated;
select t.expect('mentor sees submitted report', t.count('select count(*) from public.weekly_updates') = 1);
select t.expect('mentor cannot forge a status without review',
  t.count($q$with u as (update public.weekly_updates set status = 'reviewed' returning 1) select count(*) from u$q$) = 0
  or t.fails($q$update public.weekly_updates set status = 'reviewed'$q$));
select public.review_weekly_update((select id from public.weekly_updates limit 1), 'needs_revision', 'Please add more detail');
select t.expect('revision requested is stored in history',
  t.count($q$select count(*) from public.mentor_reviews where status = 'needs_revision' and feedback = 'Please add more detail'$q$) = 1);
select t.expect('cannot review twice (already needs_revision)',
  t.fails($q$select public.review_weekly_update((select id from public.weekly_updates limit 1), 'reviewed', null)$q$));
reset role;

select t.expect('student notified of revision request',
  (select count(*) from public.notifications where user_id = :'a1' and type = 'revision_requested') = 1);

select t.as_user(:'a1');
set role authenticated;
select t.expect('student sees mentor feedback',
  t.count($q$select count(*) from public.mentor_reviews where feedback = 'Please add more detail'$q$) = 1);
update public.weekly_updates set work_completed = 'Set up env and wrote the first pipeline' where student_id = :'a1';
select t.expect('student can edit while revision is requested',
  (select status from public.weekly_updates where student_id = :'a1') = 'needs_revision');
update public.weekly_updates set status = 'pending_review' where student_id = :'a1';
select t.expect('resubmission increments revision and keeps both snapshots',
  (select revision_no from public.weekly_updates where student_id = :'a1') = 2
  and t.count('select count(*) from public.weekly_update_revisions') = 2
  and t.count($q$select count(*) from public.weekly_update_revisions where work_completed = 'Set up the dev environment'$q$) = 1);
select t.expect('student cannot delete a submitted report',
  t.count($q$with d as (delete from public.weekly_updates where student_id = '00000000-0000-0000-0000-0000000000a1' returning 1) select count(*) from d$q$) = 0);
reset role;

select t.expect('mentor notified of resubmission',
  (select count(*) from public.notifications where user_id = :'b1' and type = 'weekly_resubmitted') = 1);

select t.as_user(:'b1');
set role authenticated;
select public.review_weekly_update((select id from public.weekly_updates limit 1), 'reviewed', null);
select t.expect('review history keeps both decisions (feedback optional)',
  t.count('select count(*) from public.mentor_reviews') = 2
  and t.count($q$select count(*) from public.mentor_reviews where feedback is null and status = 'reviewed'$q$) = 1);
select t.expect('mentor review is immutable',
  t.fails($q$update public.mentor_reviews set feedback = 'rewritten'$q$) and t.fails($q$delete from public.mentor_reviews$q$));
select t.expect('review records mentor, submission, status, timestamp',
  t.count($q$select count(*) from public.mentor_reviews where mentor_id is not null and weekly_update_id is not null and created_at is not null$q$) = 2);
select t.expect('directory shows progress for mentor',
  (select weeks_reviewed from public.student_directory) = 1 and (select weeks_submitted from public.student_directory) = 1);
reset role;

-- =====================================================================
-- 5. Achievements, file rows, storage policies
-- =====================================================================
select t.as_user(:'a1');
set role authenticated;
insert into public.achievements (student_id, title, category, organisation, achieved_on, description)
values (:'a1', 'Smart India Hackathon', 'hackathon', 'MHRD', current_date - 10, 'Finalist'),
       (:'a1', 'Coursera ML', 'online_course', 'Coursera', current_date - 20, '');
select t.expect('invalid achievement category rejected',
  t.fails($q$insert into public.achievements (student_id, title, category, achieved_on) values ('00000000-0000-0000-0000-0000000000a1', 'x', 'nonsense', current_date)$q$));

insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, achievement_id)
select :'a1', 'achievement-documents', :'a1' || '/aaa-sih.pdf', 'sih.pdf', 'application/pdf', 12345, 'achievement', id
  from public.achievements where title = 'Smart India Hackathon';
insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, achievement_id)
select :'a1', 'achievement-documents', :'a1' || '/bbb-coursera.png', 'c.png', 'image/png', 999, 'achievement', id
  from public.achievements where title = 'Coursera ML';
insert into storage.objects (bucket_id, name) values ('achievement-documents', :'a1' || '/aaa-sih.pdf'), ('achievement-documents', :'a1' || '/bbb-coursera.png');

select t.expect('cannot upload into another student storage folder',
  t.fails($q$insert into storage.objects (bucket_id, name) values ('achievement-documents', '00000000-0000-0000-0000-0000000000a2/evil.pdf')$q$));
select t.expect('file row must live under owner folder',
  t.fails($q$insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, achievement_id)
             select '00000000-0000-0000-0000-0000000000a1', 'achievement-documents', '00000000-0000-0000-0000-0000000000a2/x.pdf', 'x.pdf', 'application/pdf', 10, 'achievement', id from public.achievements limit 1$q$));
select t.expect('files over 10 MB rejected',
  t.fails($q$insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, achievement_id)
             select '00000000-0000-0000-0000-0000000000a1', 'achievement-documents', '00000000-0000-0000-0000-0000000000a1/big.pdf', 'big.pdf', 'application/pdf', 20000000, 'achievement', id from public.achievements limit 1$q$));
select t.expect('non PDF/JPG/PNG rejected',
  t.fails($q$insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, achievement_id)
             select '00000000-0000-0000-0000-0000000000a1', 'achievement-documents', '00000000-0000-0000-0000-0000000000a1/x.exe', 'x.exe', 'application/x-msdownload', 10, 'achievement', id from public.achievements limit 1$q$));
reset role;

select t.expect('mentor notified of new achievements',
  (select count(*) from public.notifications where user_id = :'b1' and type = 'achievement_submitted') = 2);

select t.as_user(:'b1');
set role authenticated;
select t.expect('mentor sees assigned student achievements and files',
  t.count('select count(*) from public.achievements') = 2 and t.count('select count(*) from public.uploaded_files') = 2);
select t.expect('mentor can read storage objects of assigned student',
  t.count('select count(*) from storage.objects') = 2);
select public.review_achievement((select id from public.achievements where title = 'Smart India Hackathon'), 'verified', 'Looks genuine');
select public.review_achievement((select id from public.achievements where title = 'Coursera ML'), 'clarification', 'Please upload the full certificate');
select t.expect('verification stored in history',
  t.count('select count(*) from public.mentor_reviews where achievement_id is not null') = 2);
reset role;

select t.as_user(:'b2');
set role authenticated;
select t.expect('unassigned mentor cannot see files, objects or achievements',
  t.count('select count(*) from public.uploaded_files') = 0 and t.count('select count(*) from storage.objects') = 0
  and t.count('select count(*) from public.achievements') = 0);
select t.expect('unassigned mentor cannot verify',
  t.fails($q$select public.review_achievement((select id from public.achievements limit 1), 'verified', null)$q$));
reset role;

select t.as_user(:'a2');
set role authenticated;
select t.expect('other student cannot see these records',
  t.count('select count(*) from public.achievements') = 0 and t.count('select count(*) from public.uploaded_files') = 0
  and t.count('select count(*) from storage.objects') = 0 and t.count('select count(*) from public.weekly_updates') = 0);
reset role;

select t.as_user(:'a1');
set role authenticated;
select t.expect('verified achievement cannot be edited or deleted',
  t.count($q$with u as (update public.achievements set title = 'Edited' where title = 'Smart India Hackathon' returning 1) select count(*) from u$q$) = 0
  and t.count($q$with d as (delete from public.achievements where title = 'Smart India Hackathon' returning 1) select count(*) from d$q$) = 0);
select t.expect('verified certificate file is preserved (row + object cannot be deleted)',
  t.count($q$with d as (delete from public.uploaded_files where path like '%aaa-sih.pdf' returning 1) select count(*) from d$q$) = 0
  and t.count($q$with d as (delete from storage.objects where name like '%aaa-sih.pdf' returning 1) select count(*) from d$q$) = 0);
update public.achievements set description = 'Added detail' where title = 'Coursera ML';
select t.expect('editing after clarification returns it to pending and re-notifies mentor',
  (select verification_status from public.achievements where title = 'Coursera ML') = 'pending');
select t.expect('unverified file can be removed (row first, then storage object)',
  t.count($q$with d as (delete from public.uploaded_files where path like '%bbb-coursera.png' returning 1) select count(*) from d$q$) = 1
  and t.count($q$with d as (delete from storage.objects where name like '%bbb-coursera.png' returning 1) select count(*) from d$q$) = 1);
reset role;
select t.expect('mentor notified of resubmitted achievement',
  (select count(*) from public.notifications where user_id = :'b1' and type = 'achievement_resubmitted') = 1);

-- =====================================================================
-- 6. Announcements, notifications, reminders, settings, portfolio
-- =====================================================================
select t.as_user(:'c1');
set role authenticated;
select public.publish_announcement('Submit your week 2 report', 'Deadline Friday', 'branches', array['inft'], '{}');
select public.publish_announcement('Mentor meeting', 'Tuesday 4pm', 'mentors', '{}', '{}');
select t.expect('admin sees all announcements', t.count('select count(*) from public.announcements') = 2);
select t.expect('announcement without branch target is rejected',
  t.fails($q$select public.publish_announcement('x', 'y', 'branches', '{}', '{}')$q$));
reset role;

select t.as_user(:'a1'); set role authenticated;
select t.expect('targeted student sees branch announcement only',
  t.count('select count(*) from public.announcements') = 1);
select t.expect('student has the announcement notification',
  t.count($q$select count(*) from public.notifications where type = 'announcement'$q$) = 1);
update public.notifications set is_read = true where type = 'announcement';
select t.expect('student can mark notification read', t.count($q$select count(*) from public.notifications where type = 'announcement' and is_read$q$) = 1);
select t.expect('student cannot rewrite notification text',
  t.fails($q$update public.notifications set title = 'hacked'$q$));
select t.expect('student cannot fabricate notifications',
  t.fails($q$insert into public.notifications (user_id, type, title) values ('00000000-0000-0000-0000-0000000000a1', 'x', 'y')$q$));
reset role;

select t.as_user(:'a2'); set role authenticated;
select t.expect('student outside target branch does not see it', t.count('select count(*) from public.announcements') = 0);
reset role;
select t.as_user(:'b1'); set role authenticated;
select t.expect('mentor sees mentor announcement only', t.count('select count(*) from public.announcements') = 1);
reset role;

-- weekly nudge (a3 has an internship in progress and no submission this week)
insert into auth.users (id, email, raw_user_meta_data) values (:'a3', 'neha.p24@vit.edu.in', '{"full_name":"Neha P"}');
select t.as_user(:'a3'); set role authenticated;
insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
values (:'a3', 'Beta Labs', 'Web', 'INFT', t.fid('Dr. Varsha Bhosale'), current_date - 6, current_date + 54);
select public.refresh_my_deadline_reminders();
select public.refresh_my_deadline_reminders();
select t.expect('weekly nudge created once (de-duplicated)',
  t.count($q$select count(*) from public.notifications where type = 'deadline_reminder'$q$) = 1);
select t.expect('faculty with a linked approved login is assigned immediately',
  (select status from public.mentor_assignments where student_id = :'a3') = 'active');
reset role;

-- settings & public portfolio
select t.as_user(:'a1'); set role authenticated;
select t.expect('public sharing blocked until college enables it', t.fails($q$select public.set_portfolio_sharing(true, false)$q$));
reset role;
select t.as_user(:'c1'); set role authenticated;
select public.admin_update_setting('allow_public_portfolios', 'true'::jsonb);
select t.expect('admin cannot edit arbitrary settings', t.fails($q$select public.admin_update_setting('admin_email_allowlist', '["x@y.z"]'::jsonb)$q$));
reset role;
select t.as_user(:'a1'); set role authenticated;
select public.set_portfolio_sharing(true, false) as token \gset
reset role;
select t.as_user(null); set role anon;
select t.expect('anon can read an opted-in portfolio (limited fields)',
  public.get_public_portfolio(:'token'::uuid) is not null
  and not (public.get_public_portfolio(:'token'::uuid) -> 'student' ? 'roll_number')
  and jsonb_array_length(public.get_public_portfolio(:'token'::uuid) -> 'achievements') = 1);
select t.expect('anon cannot read any table', t.fails('select * from public.profiles') and t.fails('select * from public.achievements'));
select t.expect('anon cannot call RPCs', t.fails($q$select public.admin_overview()$q$));
reset role;
select t.as_user(:'a1'); set role authenticated;
select public.set_portfolio_sharing(false, false);
reset role;
select t.as_user(null); set role anon;
select t.expect('portfolio disappears when sharing is turned off', public.get_public_portfolio(:'token'::uuid) is null);
reset role;

-- =====================================================================
-- 7. Admin: reassignment, analytics, authorisation, disable account
-- =====================================================================
select t.as_user(:'c1'); set role authenticated;
select public.admin_assign_mentor(:'a1', :'b2');
select t.expect('reassignment ends old row and creates a new active one',
  t.count($q$select count(*) from public.mentor_assignments where student_id = '00000000-0000-0000-0000-0000000000a1' and status = 'ended'$q$) >= 1
  and t.val($q$select mentor_id::text from public.mentor_assignments where student_id = '00000000-0000-0000-0000-0000000000a1' and status = 'active'$q$) = :'b2');
select t.expect('admin overview works', (public.admin_overview() ->> 'students')::int = 4);
select t.expect('analytics works and respects filters',
  jsonb_typeof(public.analytics_summary(null, null) -> 'by_branch') = 'array'
  and (public.analytics_summary('inft', null) -> 'totals' ->> 'students')::int = 2);
select t.expect('admin reads audit trail', t.count('select count(*) from public.audit_logs') > 5);
select t.expect('admin can read every student file row', t.count('select count(*) from public.uploaded_files') = 1);
select public.admin_authorize_admin('new.admin@vit.edu.in');
reset role;

insert into auth.users (id, email) values (gen_random_uuid(), 'new.admin@vit.edu.in');
select t.expect('pre-authorised e-mail becomes admin on sign-up',
  (select role::text from public.profiles where email = 'new.admin@vit.edu.in') = 'admin');

select t.as_user(:'b1'); set role authenticated;
select t.expect('previous mentor loses access after reassignment',
  t.count('select count(*) from public.profiles where id = ''00000000-0000-0000-0000-0000000000a1''') = 0
  and t.count('select count(*) from public.weekly_updates') = 0 and t.count('select count(*) from storage.objects') = 0);
reset role;
select t.as_user(:'b2'); set role authenticated;
select t.expect('new mentor gains access to history',
  t.count('select count(*) from public.weekly_updates') = 1 and t.count('select count(*) from public.mentor_reviews') >= 2);
reset role;

select t.as_user(:'c1'); set role authenticated;
select public.admin_set_account_active(:'a2', false);
reset role;
select t.as_user(:'a2'); set role authenticated;
select t.expect('disabled account is locked out of its data',
  t.count('select count(*) from public.profiles where id = ''00000000-0000-0000-0000-0000000000a2''') = 1
  and t.count('select count(*) from public.announcements') = 0 and t.fails($q$insert into public.achievements (student_id, title, category, achieved_on) values ('00000000-0000-0000-0000-0000000000a2', 'x', 'other', current_date)$q$));
select t.expect('disabled account reads its own profile only (to show a message)', (select is_active from public.profiles where id = :'a2') = false);
reset role;


-- =====================================================================
-- 8. Faculty directory, department enforcement, months, reassignment
-- =====================================================================
select t.expect('five departments exist', (select count(*) from public.departments) = 5);
select t.expect('faculty counts per department match the official lists',
  (select count(*) from public.faculty where department_code = 'INFT') = 22
  and (select count(*) from public.faculty where department_code = 'CMPN') = 21
  and (select count(*) from public.faculty where department_code = 'EXCS') = 17
  and (select count(*) from public.faculty where department_code = 'EXTC') = 21
  and (select count(*) from public.faculty where department_code = 'BIOM') = 9);
select t.expect('EXTC leave / visiting faculty are present but unavailable',
  (select count(*) from public.faculty where department_code = 'EXTC' and not is_available) = 2);

select t.as_user(:'a3'); set role authenticated;
select t.expect('student reads only the safe faculty view (90 selectable records)', t.count('select count(*) from public.faculty_options') = 90);
select t.expect('student cannot read the faculty table', t.count('select count(*) from public.faculty') = 0);
select t.expect('faculty view exposes no e-mail', t.fails('select email from public.faculty_options'));
select t.expect('student cannot modify faculty records',
  t.fails($q$insert into public.faculty (full_name, department_code) values ('Dr. Fake', 'INFT')$q$)
  and t.fails($q$update public.faculty set full_name = 'Hacked'$q$)
  and t.fails($q$select public.admin_add_faculty('Dr. Fake', 'INFT')$q$)
  and t.fails($q$select public.admin_set_faculty_availability(t.fid('Dr. Arun Chavan'), false)$q$));
select t.expect('changing department while keeping an INFT mentor is rejected',
  t.fails($q$update public.student_internships set department_code = 'CMPN' where student_id = '00000000-0000-0000-0000-0000000000a3'$q$));
select t.expect('picking a CMPN mentor while in INFT is rejected',
  t.fails($q$update public.student_internships set faculty_id = t.fid('Dr. Ravindra Sangle') where student_id = '00000000-0000-0000-0000-0000000000a3'$q$));
select t.expect('picking an unavailable EXTC mentor is rejected',
  t.fails($q$update public.student_internships set department_code = 'EXTC', faculty_id = t.fid('Prof. Tejal Page') where student_id = '00000000-0000-0000-0000-0000000000a3'$q$));
select t.expect('clearing the mentor is rejected',
  t.fails($q$update public.student_internships set faculty_id = null where student_id = '00000000-0000-0000-0000-0000000000a3'$q$));
update public.student_internships set mentor_name = 'Totally Different', mentor_email = 'x@y.z' where student_id = :'a3';
select t.expect('free-text mentor edits are overwritten from the faculty record',
  (select mentor_name from public.student_internships where student_id = :'a3') = 'Dr. Varsha Bhosale');
update public.student_internships set department_code = 'CMPN', faculty_id = t.fid('Dr. Ravindra Sangle') where student_id = :'a3';
select t.expect('a valid department + mentor change is accepted and stored by record id',
  (select faculty_id from public.student_internships where student_id = :'a3') is not null
  and (select mentor_name from public.student_internships where student_id = :'a3') = 'Dr. Ravindra Sangle'
  and (select branch from public.profiles where id = :'a3') = 'CMPN');
reset role;
select t.expect('unlinked faculty selection waits for linking (pending assignment)',
  (select status from public.mentor_assignments where student_id = :'a3' and status in ('active','pending')) = 'pending');

-- Every department can be selected by a student of that department (and available faculty only)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@vit.edu.in', '{"full_name":"D1"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@vit.edu.in', '{"full_name":"D2"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'd3@vit.edu.in', '{"full_name":"D3"}'),
  ('00000000-0000-0000-0000-0000000000d4', 'd4@vit.edu.in', '{"full_name":"D4"}'),
  ('00000000-0000-0000-0000-0000000000d5', 'd5@vit.edu.in', '{"full_name":"D5"}');
select t.as_user('00000000-0000-0000-0000-0000000000d1'); set role authenticated;
insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
values ('00000000-0000-0000-0000-0000000000d1', 'Co', 'Dom', 'INFT', t.fid('Dr. Neha Kudu'), current_date, current_date + 30);
select t.as_user('00000000-0000-0000-0000-0000000000d2');
insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
values ('00000000-0000-0000-0000-0000000000d2', 'Co', 'Dom', 'CMPN', t.fid('Prof. Shivani Herlekar'), current_date, current_date + 30);
select t.as_user('00000000-0000-0000-0000-0000000000d3');
insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
values ('00000000-0000-0000-0000-0000000000d3', 'Co', 'Dom', 'EXCS', t.fid('Prof. Faiz Rangari'), current_date, current_date + 30);
select t.as_user('00000000-0000-0000-0000-0000000000d4');
insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
values ('00000000-0000-0000-0000-0000000000d4', 'Co', 'Dom', 'EXTC', t.fid('Prof. Vaishali Patil'), current_date, current_date + 30);
select t.expect('EXTC student cannot pick the long-leave faculty member',
  t.fails($q$update public.student_internships set faculty_id = t.fid('Prof. Harshada Rajale') where student_id = '00000000-0000-0000-0000-0000000000d4'$q$));
select t.as_user('00000000-0000-0000-0000-0000000000d5');
insert into public.student_internships (student_id, company_name, domain, department_code, faculty_id, start_date, end_date)
values ('00000000-0000-0000-0000-0000000000d5', 'Co', 'Dom', 'BIOM', t.fid('Dr. Gajanan Nagare'), current_date, current_date + 30);
select t.expect('BIOM cannot pick INFT',
  t.fails($q$update public.student_internships set faculty_id = t.fid('Dr. Neha Kudu') where student_id = '00000000-0000-0000-0000-0000000000d5'$q$));
select t.as_user('00000000-0000-0000-0000-0000000000d1');
select t.expect('INFT cannot pick BIOM',
  t.fails($q$update public.student_internships set faculty_id = t.fid('Dr. Gajanan Nagare') where student_id = '00000000-0000-0000-0000-0000000000d1'$q$));
reset role;
select t.expect('each department student is stored with their own department mentor',
  (select count(*) from public.student_internships i join public.faculty f on f.id = i.faculty_id
    where i.student_id::text like '00000000-0000-0000-0000-0000000000d%' and i.department_code = f.department_code) = 5);

-- Admin faculty management
select t.as_user(:'c1'); set role authenticated;
select t.expect('admin reads the full faculty table', t.count('select count(*) from public.faculty') = 90);
select public.admin_add_faculty('Dr. Test Person', 'BIOM', 'Associate Professor', null);
select t.expect('admin can add faculty and it shows in the student view',
  t.count($q$select count(*) from public.faculty_options where full_name = 'Dr. Test Person' and department_code = 'BIOM'$q$) = 1);
select t.expect('duplicate faculty name in a department is rejected',
  t.fails($q$select public.admin_add_faculty('dr. test person', 'BIOM')$q$));
select public.admin_update_faculty(t.fid('Dr. Test Person'), 'Dr. Test Renamed', 'INFT', 'Professor', null);
select t.expect('admin can rename and move faculty to another department',
  t.count($q$select count(*) from public.faculty where full_name = 'Dr. Test Renamed' and department_code = 'INFT'$q$) = 1);
select t.expect('unreferenced faculty is deleted', public.admin_remove_faculty(t.fid('Dr. Test Renamed')) = 'deleted');
select public.admin_set_faculty_availability(t.fid('Prof. Tejal Page'), true, null);
select t.expect('admin can make unavailable faculty available again',
  (select is_available from public.faculty where full_name = 'Prof. Tejal Page'));

-- Reassignment preserves history; new mentor sees past work
select public.admin_link_faculty(t.fid('Dr. Kanchan Dhuri'), :'b1');
select public.admin_assign_faculty(:'a1', t.fid('Dr. Kanchan Dhuri')) as assigned_status \gset
select t.expect('admin assigns a student to a faculty member with a linked login',
  :'assigned_status' = 'active'
  and (select mentor_id from public.mentor_assignments where student_id = :'a1' and status = 'active') = :'b1');
select t.expect('admin view shows the faculty on the directory row',
  (select faculty_name from public.student_directory where student_id = :'a1') = 'Dr. Kanchan Dhuri');
reset role;
select t.as_user(:'b1'); set role authenticated;
select t.expect('assigned mentor sees the student and their weekly updates',
  t.count($q$select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'$q$) = 1
  and t.count('select count(*) from public.weekly_updates') = 1);
reset role;
select t.as_user(:'c1'); set role authenticated;
select public.admin_assign_faculty(:'a1', t.fid('Dr. Varsha Bhosale'));
select t.expect('reassignment ends the old mentor row but keeps review history',
  t.count($q$select count(*) from public.mentor_assignments where student_id = '00000000-0000-0000-0000-0000000000a1' and status = 'ended'$q$) >= 1
  and t.count($q$select count(*) from public.mentor_reviews where student_id = '00000000-0000-0000-0000-0000000000a1'$q$) >= 2);
select t.expect('cannot assign an unavailable faculty member',
  t.fails($q$select public.admin_assign_faculty('00000000-0000-0000-0000-0000000000a1', t.fid('Prof. Harshada Rajale'))$q$));
reset role;
select t.as_user(:'b1'); set role authenticated;
select t.expect('previous mentor loses access to the reassigned student',
  t.count($q$select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'$q$) = 0
  and t.count('select count(*) from public.weekly_updates') = 0);
reset role;
select t.as_user(:'b2'); set role authenticated;
select t.expect('new mentor receives the student and the history',
  t.count($q$select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'$q$) = 1
  and t.count('select count(*) from public.weekly_updates') = 1);
reset role;

-- Unavailable / removed faculty with students: records preserved, admins told to reassign
select t.as_user(:'c1'); set role authenticated;
select public.admin_set_faculty_availability(t.fid('Dr. Varsha Bhosale'), false, 'Sabbatical') as affected \gset
select t.expect('marking faculty unavailable reports the students that need reassignment', :'affected'::int = 1);
select t.expect('student keeps the mentor relationship (history preserved)',
  (select faculty_id from public.student_internships where student_id = :'a1') = t.fid('Dr. Varsha Bhosale')
  and (select status from public.mentor_assignments where student_id = :'a1' and status in ('active','pending')) = 'active');
select public.admin_remove_faculty(t.fid('Dr. Varsha Bhosale')) as removed_as \gset
select t.expect('removing referenced faculty archives instead of deleting',
  :'removed_as' = 'archived'
  and (select is_archived from public.faculty where full_name = 'Dr. Varsha Bhosale' order by is_archived desc limit 1)
  and t.count($q$select count(*) from public.student_internships where faculty_id is not null$q$) >= 5);
select t.expect('archived faculty disappear from the student dropdown',
  t.count($q$select count(*) from public.faculty_options where full_name = 'Dr. Varsha Bhosale'$q$) = 0);
select t.expect('admins are notified that reassignment is needed',
  t.count($q$select count(*) from public.notifications where type = 'faculty_unavailable'$q$) >= 1);
select t.expect('directory exposes the unavailable/archived state for reassignment',
  (select faculty_archived from public.student_directory where student_id = :'a1'));
reset role;

-- Months: students add months; everything is open immediately
select t.as_user(:'a1'); set role authenticated;
select t.expect('months already used are counted', (select months_added from public.student_internships where student_id = :'a1') = 1);
select t.expect('student adds a month', public.add_internship_month() = 2);
select t.expect('directory total follows added months (4 weeks each)', (select weeks_total from public.student_directory where student_id = :'a1') = 8);
insert into public.weekly_updates (internship_id, student_id, month_no, week_no, work_completed, status)
values ((select id from public.student_internships where student_id = :'a1'), :'a1', 2, 4, 'Future-dated week is open', 'draft');
select t.expect('any week of an added month can be filled in right away (not locked)',
  t.count($q$select count(*) from public.weekly_updates where month_no = 2 and week_no = 4$q$) = 1);
select t.expect('a month that has updates cannot be removed', t.fails('select public.remove_internship_month()'));
delete from public.weekly_updates where month_no = 2 and week_no = 4;
select t.expect('an empty last month can be taken back', public.remove_internship_month() = 1);
insert into public.weekly_updates (internship_id, student_id, month_no, week_no, work_completed, status)
values ((select id from public.student_internships where student_id = :'a1'), :'a1', 1, 6, 'Optional sixth week', 'pending_review');
select t.expect('optional weeks 5 and 6 are accepted', t.count($q$select count(*) from public.weekly_updates where month_no = 1 and week_no = 6$q$) = 1);
select t.expect('optional weeks do not count towards required progress',
  (select weeks_submitted from public.student_directory where student_id = :'a1') = (select count(*) from public.weekly_updates where student_id = :'a1' and week_no <= 4 and status <> 'draft'));
select t.expect('month 25 is rejected',
  t.fails($q$insert into public.weekly_updates (internship_id, student_id, month_no, week_no) values ((select id from public.student_internships where student_id = '00000000-0000-0000-0000-0000000000a1'), '00000000-0000-0000-0000-0000000000a1', 25, 1)$q$));
reset role;
select t.as_user(:'b2'); set role authenticated;
select t.expect('mentors cannot add months', t.fails('select public.add_internship_month()'));
reset role;
select t.as_user('00000000-0000-0000-0000-0000000000d1'); set role authenticated;
select t.expect('a student with no months starts at zero and can add one', public.add_internship_month() = 1);
reset role;

-- offer letter (0011)
select t.as_user(:'a1'); set role authenticated;
insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, internship_id)
select :'a1', 'student-certificates', :'a1' || '/offer-1.pdf', 'offer.pdf', 'application/pdf', 5000, 'offer_letter', id
  from public.student_internships where student_id = :'a1';
select t.expect('student can attach an offer letter to their internship',
  t.count($q$select count(*) from public.uploaded_files where kind = 'offer_letter'$q$) = 1);
select t.expect('only one offer letter per internship',
  t.fails($q$insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, internship_id)
             select '00000000-0000-0000-0000-0000000000a1', 'student-certificates', '00000000-0000-0000-0000-0000000000a1/offer-2.pdf', 'o2.pdf', 'application/pdf', 5000, 'offer_letter', id from public.student_internships where student_id = '00000000-0000-0000-0000-0000000000a1'$q$));
select t.expect('an offer letter cannot hang off a weekly update',
  t.fails($q$insert into public.uploaded_files (owner_id, bucket, path, original_name, mime_type, size_bytes, kind, weekly_update_id)
             select '00000000-0000-0000-0000-0000000000a1', 'student-certificates', '00000000-0000-0000-0000-0000000000a1/offer-3.pdf', 'o3.pdf', 'application/pdf', 5000, 'offer_letter', id from public.weekly_updates limit 1$q$));
reset role;
select t.as_user(:'b2'); set role authenticated;   -- b2 is a1's current mentor (admin reassignment above)
select t.expect('the assigned mentor can see the offer letter',
  t.count($q$select count(*) from public.uploaded_files where kind = 'offer_letter'$q$) = 1);
reset role;
select t.as_user(:'b1'); set role authenticated;
select t.expect('a mentor who is not assigned cannot see it',
  t.count($q$select count(*) from public.uploaded_files where kind = 'offer_letter'$q$) = 0);
reset role;

-- =====================================================================
\echo '==== RESULTS ===='
select case when ok then 'PASS  ' else 'FAIL  ' end || name as result from t.results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
do $$ begin
  if exists (select 1 from t.results where not ok) then raise exception 'database tests failed'; end if;
end $$;
