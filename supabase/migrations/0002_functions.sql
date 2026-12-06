-- =====================================================================
-- 0002 · Functions, triggers and privileged RPCs
-- Every privileged action runs inside a SECURITY DEFINER function that
-- re-checks the caller's role from the database (never from the client).
-- EXECUTE grants are set in 0003.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Role helpers (used by RLS policies and RPCs)
-- ---------------------------------------------------------------------
create or replace function public.is_account_active()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_active from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.my_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.is_active and p.approval_status = 'approved')
$$;

create or replace function public.is_approved_mentor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'mentor' and p.is_active and p.approval_status = 'approved')
$$;

-- Is the caller an approved mentor with an ACTIVE assignment to this student?
create or replace function public.is_mentor_of(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.mentor_assignments a
    join public.profiles m on m.id = a.mentor_id
    where a.student_id = p_student
      and a.mentor_id = auth.uid()
      and a.status = 'active'
      and m.role = 'mentor' and m.approval_status = 'approved' and m.is_active)
$$;

-- Is p_mentor the caller's own currently assigned mentor? (students read their mentor's profile)
create or replace function public.is_my_mentor(p_mentor uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.mentor_assignments a
    where a.student_id = auth.uid() and a.mentor_id = p_mentor and a.status = 'active')
$$;

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.log_audit(
  p_action text, p_entity_type text, p_entity_id uuid, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
end $$;

create or replace function public.notify_user(
  p_user uuid, p_type text, p_title text, p_body text default null,
  p_link text default null, p_dedupe text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  insert into public.notifications (user_id, type, title, body, link, dedupe_key)
  values (p_user, p_type, p_title, p_body, p_link, p_dedupe)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
end $$;

create or replace function public.notify_admins(
  p_type text, p_title text, p_body text default null, p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from public.profiles where role = 'admin' and is_active loop
    perform public.notify_user(r.id, p_type, p_title, p_body, p_link);
  end loop;
end $$;

-- Deadline for a weekly slot: slots are consecutive 7-day windows from the internship start.
create or replace function public.weekly_deadline(p_start date, p_month int, p_week int)
returns date language sql immutable as $$
  select p_start + (((p_month - 1) * 4 + p_week) * 7 - 1)
$$;

create or replace function public.academic_year(p_date date)
returns text language sql immutable as $$
  select case when p_date is null then null
              when extract(month from p_date) >= 7
                then extract(year from p_date)::int || '-' || right((extract(year from p_date)::int + 1)::text, 2)
                else (extract(year from p_date)::int - 1) || '-' || right(extract(year from p_date)::int::text, 2)
         end
$$;

-- ---------------------------------------------------------------------
-- New auth user → profile.  Enforces e-mail domains; role comes ONLY from
-- this function (never trusted from the client). 'admin' is possible only
-- for e-mails on the admin allow-list, which only existing admins / the
-- SQL editor can modify.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_email          text := lower(btrim(new.email));
  v_domain         text := split_part(lower(btrim(new.email)), '@', 2);
  v_meta_role      text := lower(coalesce(new.raw_user_meta_data ->> 'role', 'student'));
  v_role           public.user_role;
  v_status         text := 'approved';
  v_student_domain text;
  v_mentor_domains jsonb;
  v_allow          jsonb;
  v_name           text;
begin
  if v_email is null or v_email = '' then
    raise exception 'An e-mail address is required';
  end if;

  select value #>> '{}' into v_student_domain from public.app_settings where key = 'student_email_domain';
  select value into v_mentor_domains from public.app_settings where key = 'mentor_email_domains';
  select value into v_allow from public.app_settings where key = 'admin_email_allowlist';

  if coalesce(v_allow, '[]'::jsonb) @> to_jsonb(v_email) then
    v_role := 'admin';
  elsif v_meta_role = 'mentor' then
    if not (coalesce(v_mentor_domains, '[]'::jsonb) @> to_jsonb(v_domain)) then
      raise exception 'Mentors must register with an official college e-mail address';
    end if;
    v_role := 'mentor';
    v_status := 'pending';
  else
    if v_domain is distinct from v_student_domain then
      raise exception 'Students must register with an official @% e-mail address', v_student_domain;
    end if;
    v_role := 'student';
  end if;

  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');

  insert into public.profiles (id, role, email, full_name, department, faculty_id, approval_status)
  values (
    new.id, v_role, v_email, coalesce(v_name, split_part(v_email, '@', 1)),
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'department', '')), ''),
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'faculty_id', '')), ''),
    v_status);

  if v_role = 'mentor' then
    perform public.notify_admins(
      'mentor_registered', 'New mentor registration',
      coalesce(v_name, v_email) || ' (' || v_email || ') is waiting for approval.',
      '/admin/mentors');
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profile e-mail in step with auth e-mail (and keep the domain rules).
create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_role public.user_role; v_domain text := split_part(lower(btrim(new.email)), '@', 2);
        v_student_domain text; v_mentor_domains jsonb;
begin
  select role into v_role from public.profiles where id = new.id;
  if v_role is null then return new; end if;
  select value #>> '{}' into v_student_domain from public.app_settings where key = 'student_email_domain';
  select value into v_mentor_domains from public.app_settings where key = 'mentor_email_domains';
  if v_role = 'student' and v_domain is distinct from v_student_domain then
    raise exception 'Students must use an official @% e-mail address', v_student_domain;
  elsif v_role = 'mentor' and not (coalesce(v_mentor_domains, '[]'::jsonb) @> to_jsonb(v_domain)) then
    raise exception 'Mentors must use an official college e-mail address';
  end if;
  update public.profiles set email = lower(btrim(new.email)) where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------
-- profiles: updated_at + audit of important edits
-- ---------------------------------------------------------------------
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

create or replace function public.profiles_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb;
begin
  v_old := jsonb_build_object('full_name', old.full_name, 'branch', old.branch, 'roll_number', old.roll_number,
                              'department', old.department, 'faculty_id', old.faculty_id, 'phone', old.phone);
  v_new := jsonb_build_object('full_name', new.full_name, 'branch', new.branch, 'roll_number', new.roll_number,
                              'department', new.department, 'faculty_id', new.faculty_id, 'phone', new.phone);
  if v_old is distinct from v_new then
    perform public.log_audit('profile.updated', 'profile', new.id,
      jsonb_build_object('before', v_old, 'after', v_new, 'email', new.email));
  end if;
  return new;
end $$;

create trigger profiles_audit_trg after update on public.profiles
  for each row execute function public.profiles_audit();

-- ---------------------------------------------------------------------
-- Mentor matching.  A mentor is "matched" only if an APPROVED, active
-- mentor account exists with that e-mail; otherwise the request is parked
-- as a pending assignment for admin approval.
-- ---------------------------------------------------------------------
create or replace function public.sync_assignment(
  p_student uuid, p_email text, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_mentor uuid;
  v_cur    public.mentor_assignments%rowtype;
  v_has    boolean;
  v_sname  text;
begin
  select id into v_mentor from public.profiles
   where email = lower(btrim(p_email)) and role = 'mentor' and approval_status = 'approved' and is_active;

  select * into v_cur from public.mentor_assignments
   where student_id = p_student and status in ('active', 'pending');
  v_has := found;

  if v_has and v_mentor is not null and v_cur.status = 'active' and v_cur.mentor_id = v_mentor then
    return;
  end if;
  if v_has then
    update public.mentor_assignments set status = 'ended', ended_at = now() where id = v_cur.id;
  end if;

  select full_name into v_sname from public.profiles where id = p_student;

  if v_mentor is not null then
    insert into public.mentor_assignments
      (student_id, mentor_id, requested_mentor_email, requested_mentor_name, status, source)
    values (p_student, v_mentor, lower(btrim(p_email)), p_name, 'active', 'auto');
    perform public.notify_user(v_mentor, 'student_assigned', 'New student assigned',
      coalesce(v_sname, 'A student') || ' has been assigned to you.', '/mentor/students/' || p_student);
    perform public.notify_user(p_student, 'mentor_assigned', 'Mentor linked',
      'Your internship mentor has been linked to your account.', '/student/internship');
  else
    insert into public.mentor_assignments
      (student_id, mentor_id, requested_mentor_email, requested_mentor_name, status, source)
    values (p_student, null, lower(btrim(p_email)), p_name, 'pending', 'auto');
    perform public.notify_admins('assignment_pending', 'Mentor assignment needs approval',
      coalesce(v_sname, 'A student') || ' named "' || p_name || '" (' || lower(btrim(p_email)) ||
      ') as mentor, but no approved mentor account matches.', '/admin/mentors');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- student_internships triggers
-- ---------------------------------------------------------------------
create or replace function public.internships_before()
returns trigger language plpgsql as $$
begin
  new.mentor_email := lower(btrim(new.mentor_email));
  new.company_name := btrim(new.company_name);
  new.domain       := btrim(new.domain);
  new.mentor_name  := btrim(new.mentor_name);
  new.updated_at   := now();
  return new;
end $$;

create trigger internships_before_trg before insert or update on public.student_internships
  for each row execute function public.internships_before();

create or replace function public.internships_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set internship_profile_completed = true where id = new.student_id;
    perform public.log_audit('internship.created', 'internship', new.id,
      jsonb_build_object('company', new.company_name, 'domain', new.domain));
    perform public.sync_assignment(new.student_id, new.mentor_email, new.mentor_name);
  else
    if (old.company_name, old.domain, old.mentor_name, old.mentor_email, old.start_date, old.end_date)
       is distinct from
       (new.company_name, new.domain, new.mentor_name, new.mentor_email, new.start_date, new.end_date) then
      perform public.log_audit('internship.updated', 'internship', new.id, jsonb_build_object(
        'before', to_jsonb(old) - 'created_at' - 'updated_at',
        'after',  to_jsonb(new) - 'created_at' - 'updated_at'));
    end if;
    if old.mentor_email is distinct from new.mentor_email then
      perform public.sync_assignment(new.student_id, new.mentor_email, new.mentor_name);
    end if;
  end if;
  return new;
end $$;

create trigger internships_after_trg after insert or update on public.student_internships
  for each row execute function public.internships_after();

-- ---------------------------------------------------------------------
-- weekly_updates triggers
-- ---------------------------------------------------------------------
create or replace function public.weekly_updates_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_start date;
begin
  if tg_op = 'UPDATE' then
    if (new.internship_id, new.student_id, new.month_no, new.week_no)
       is distinct from (old.internship_id, old.student_id, old.month_no, old.week_no) then
      raise exception 'A weekly update cannot be moved to another week';
    end if;
    -- students can never put a submission into a mentor-controlled state
    if new.status = 'needs_revision' and old.status <> 'needs_revision' and auth.uid() = old.student_id then
      raise exception 'Only your mentor can request a revision';
    end if;
    new.revision_no  := old.revision_no;
    new.submitted_at := old.submitted_at;
    new.late         := old.late;
  end if;

  if new.status = 'pending_review' and (tg_op = 'INSERT' or old.status <> 'pending_review') then
    if length(btrim(coalesce(new.work_completed, ''))) = 0 then
      raise exception 'Describe the work you completed before submitting';
    end if;
    select start_date into v_start from public.student_internships where id = new.internship_id;
    new.revision_no  := case when tg_op = 'INSERT' then 1 else old.revision_no + 1 end;
    new.submitted_at := now();
    new.late         := current_date > public.weekly_deadline(v_start, new.month_no, new.week_no);
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger weekly_updates_before_trg before insert or update on public.weekly_updates
  for each row execute function public.weekly_updates_before();

create or replace function public.weekly_updates_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_mentor uuid; v_name text;
begin
  if new.status = 'pending_review' and (tg_op = 'INSERT' or old.status <> 'pending_review') then
    insert into public.weekly_update_revisions
      (weekly_update_id, revision_no, work_completed, tasks_performed, skills_learned, challenges, submitted_at)
    values (new.id, new.revision_no, new.work_completed, new.tasks_performed,
            new.skills_learned, new.challenges, new.submitted_at);

    select mentor_id into v_mentor from public.mentor_assignments
     where student_id = new.student_id and status = 'active';
    select full_name into v_name from public.profiles where id = new.student_id;
    perform public.notify_user(v_mentor,
      case when new.revision_no > 1 then 'weekly_resubmitted' else 'weekly_submitted' end,
      case when new.revision_no > 1 then 'Revised weekly update received' else 'New weekly update submitted' end,
      coalesce(v_name, 'A student') || ' submitted Month ' || new.month_no || ', Week ' || new.week_no || '.',
      '/mentor/review/' || new.id);
  end if;
  return new;
end $$;

create trigger weekly_updates_after_trg after insert or update on public.weekly_updates
  for each row execute function public.weekly_updates_after();

-- ---------------------------------------------------------------------
-- achievements triggers
-- ---------------------------------------------------------------------
create or replace function public.achievements_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and auth.uid() = old.student_id then
    new.verification_status := 'pending';    -- any student edit goes back for verification
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger achievements_before_trg before update on public.achievements
  for each row execute function public.achievements_before();

create or replace function public.achievements_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_mentor uuid; v_name text;
begin
  if tg_op = 'INSERT' or (old.verification_status <> 'pending' and new.verification_status = 'pending') then
    select mentor_id into v_mentor from public.mentor_assignments
     where student_id = new.student_id and status = 'active';
    select full_name into v_name from public.profiles where id = new.student_id;
    perform public.notify_user(v_mentor,
      case when tg_op = 'INSERT' then 'achievement_submitted' else 'achievement_resubmitted' end,
      case when tg_op = 'INSERT' then 'New certificate / achievement uploaded' else 'Achievement resubmitted' end,
      coalesce(v_name, 'A student') || ': ' || new.title,
      '/mentor/certificates');
  end if;
  return new;
end $$;

create trigger achievements_after_trg after insert or update on public.achievements
  for each row execute function public.achievements_after();

-- ---------------------------------------------------------------------
-- uploaded_files validation (ownership, path and lock state)
-- ---------------------------------------------------------------------
create or replace function public.uploaded_files_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_status text; v_student uuid;
begin
  if split_part(new.path, '/', 1) <> new.owner_id::text then
    raise exception 'File path must start with the owner id';
  end if;
  if new.weekly_update_id is not null then
    select status, student_id into v_status, v_student from public.weekly_updates where id = new.weekly_update_id;
    if v_student is distinct from new.owner_id then raise exception 'That weekly update is not yours'; end if;
    if v_status not in ('draft', 'needs_revision') then
      raise exception 'This weekly update is locked while it is under review';
    end if;
  elsif new.achievement_id is not null then
    select verification_status, student_id into v_status, v_student from public.achievements where id = new.achievement_id;
    if v_student is distinct from new.owner_id then raise exception 'That achievement is not yours'; end if;
    if v_status = 'verified' then raise exception 'Verified achievements cannot be changed'; end if;
  elsif new.internship_id is not null then
    select student_id into v_student from public.student_internships where id = new.internship_id;
    if v_student is distinct from new.owner_id then raise exception 'That internship is not yours'; end if;
  end if;
  return new;
end $$;

create trigger uploaded_files_before_trg before insert on public.uploaded_files
  for each row execute function public.uploaded_files_before();

-- =====================================================================
-- RPCs  (all re-check authorisation from the database)
-- =====================================================================

-- Mentor: review a weekly submission (appends to history, never overwrites)
create or replace function public.review_weekly_update(
  p_update uuid, p_status text, p_feedback text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare w public.weekly_updates%rowtype; v_review uuid; v_fb text := nullif(btrim(coalesce(p_feedback, '')), '');
begin
  if p_status not in ('reviewed', 'needs_revision') then
    raise exception 'Invalid review status';
  end if;
  select * into w from public.weekly_updates where id = p_update for update;
  if not found then raise exception 'Submission not found'; end if;
  if not public.is_mentor_of(w.student_id) then
    raise exception 'You are not assigned to this student';
  end if;
  if w.status <> 'pending_review' then
    raise exception 'This submission is not waiting for review';
  end if;

  insert into public.mentor_reviews (mentor_id, student_id, weekly_update_id, revision_no, status, feedback)
  values (auth.uid(), w.student_id, w.id, w.revision_no, p_status, v_fb)
  returning id into v_review;

  update public.weekly_updates set status = p_status where id = w.id;

  perform public.notify_user(w.student_id,
    case when p_status = 'reviewed' then 'weekly_reviewed' else 'revision_requested' end,
    case when p_status = 'reviewed' then 'Weekly update reviewed' else 'Revision requested' end,
    'Month ' || w.month_no || ', Week ' || w.week_no ||
      case when v_fb is not null then ': ' || left(v_fb, 140) else '' end,
    '/student/weekly?week=' || w.id);
  perform public.log_audit('review.weekly', 'weekly_update', w.id,
    jsonb_build_object('status', p_status, 'student_id', w.student_id, 'revision_no', w.revision_no));
  return v_review;
end $$;

-- Mentor: verify / reject / ask clarification on a certificate or achievement
create or replace function public.review_achievement(
  p_achievement uuid, p_status text, p_feedback text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.achievements%rowtype; v_review uuid; v_fb text := nullif(btrim(coalesce(p_feedback, '')), '');
begin
  if p_status not in ('verified', 'rejected', 'clarification') then
    raise exception 'Invalid verification status';
  end if;
  select * into a from public.achievements where id = p_achievement for update;
  if not found then raise exception 'Achievement not found'; end if;
  if not public.is_mentor_of(a.student_id) then
    raise exception 'You are not assigned to this student';
  end if;

  insert into public.mentor_reviews (mentor_id, student_id, achievement_id, status, feedback)
  values (auth.uid(), a.student_id, a.id, p_status, v_fb)
  returning id into v_review;

  update public.achievements set verification_status = p_status where id = a.id;

  perform public.notify_user(a.student_id, 'achievement_' || p_status,
    case p_status when 'verified' then 'Certificate verified'
                  when 'rejected' then 'Certificate rejected'
                  else 'Clarification requested' end,
    a.title || case when v_fb is not null then ': ' || left(v_fb, 140) else '' end,
    '/student/achievements');
  perform public.log_audit('review.achievement', 'achievement', a.id,
    jsonb_build_object('status', p_status, 'student_id', a.student_id));
  return v_review;
end $$;

-- Admin: approve / reject a mentor registration
create or replace function public.admin_review_mentor(
  p_mentor uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare m public.profiles%rowtype; r record;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into m from public.profiles where id = p_mentor and role = 'mentor';
  if not found then raise exception 'Mentor not found'; end if;

  update public.profiles
     set approval_status = case when p_approve then 'approved' else 'rejected' end,
         approval_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_mentor;

  perform public.notify_user(p_mentor, 'mentor_review',
    case when p_approve then 'Your mentor account is approved' else 'Your mentor registration was declined' end,
    coalesce(nullif(btrim(coalesce(p_note, '')), ''), case when p_approve then 'You can now see the students assigned to you.' else null end),
    '/mentor');

  if p_approve then
    -- link students who already named this mentor and were waiting for approval
    for r in select a.id, a.student_id from public.mentor_assignments a
              where a.status = 'pending' and a.requested_mentor_email = m.email loop
      update public.mentor_assignments
         set mentor_id = p_mentor, status = 'active', source = 'auto', assigned_by = auth.uid()
       where id = r.id;
      perform public.notify_user(p_mentor, 'student_assigned', 'New student assigned',
        'A student has been linked to you.', '/mentor/students/' || r.student_id);
      perform public.notify_user(r.student_id, 'mentor_assigned', 'Mentor linked',
        'Your mentor ' || m.full_name || ' has been approved and linked to your account.', '/student/internship');
    end loop;
  end if;

  perform public.log_audit(case when p_approve then 'mentor.approved' else 'mentor.rejected' end,
    'profile', p_mentor, jsonb_build_object('email', m.email, 'note', p_note));
end $$;

-- Admin: assign or reassign a student's mentor
create or replace function public.admin_assign_mentor(p_student uuid, p_mentor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_student public.profiles%rowtype; v_mentor public.profiles%rowtype;
        v_email text; v_name text;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into v_student from public.profiles where id = p_student and role = 'student';
  if not found then raise exception 'Student not found'; end if;
  select * into v_mentor from public.profiles
   where id = p_mentor and role = 'mentor' and approval_status = 'approved' and is_active;
  if not found then raise exception 'Choose an approved, active mentor account'; end if;

  select mentor_email, mentor_name into v_email, v_name from public.student_internships where student_id = p_student;

  update public.mentor_assignments set status = 'ended', ended_at = now()
   where student_id = p_student and status in ('active', 'pending');
  insert into public.mentor_assignments
    (student_id, mentor_id, requested_mentor_email, requested_mentor_name, status, source, assigned_by)
  values (p_student, p_mentor, coalesce(v_email, v_mentor.email), coalesce(v_name, v_mentor.full_name),
          'active', 'admin', auth.uid());

  perform public.notify_user(p_mentor, 'student_assigned', 'New student assigned',
    v_student.full_name || ' has been assigned to you.', '/mentor/students/' || p_student);
  perform public.notify_user(p_student, 'mentor_assigned', 'Mentor assigned',
    v_mentor.full_name || ' is now your mentor.', '/student/internship');
  perform public.log_audit('assignment.set', 'profile', p_student,
    jsonb_build_object('mentor_id', p_mentor, 'mentor_email', v_mentor.email));
end $$;

-- Admin: enable / disable an account
create or replace function public.admin_set_account_active(p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot disable your own account'; end if;
  update public.profiles set is_active = p_active where id = p_user returning email into v_email;
  if not found then raise exception 'User not found'; end if;
  perform public.log_audit(case when p_active then 'account.enabled' else 'account.disabled' end,
    'profile', p_user, jsonb_build_object('email', v_email));
end $$;

-- Admin: authorise another administrator (promote existing user or pre-authorise an e-mail)
create or replace function public.admin_authorize_admin(p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare v_email text := lower(btrim(p_email)); v_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid e-mail address'; end if;
  select id into v_id from public.profiles where email = v_email;
  if v_id is not null then
    update public.profiles set role = 'admin', approval_status = 'approved' where id = v_id;
    perform public.log_audit('admin.promoted', 'profile', v_id, jsonb_build_object('email', v_email));
    return 'promoted';
  end if;
  update public.app_settings
     set value = value || to_jsonb(v_email), updated_at = now(), updated_by = auth.uid()
   where key = 'admin_email_allowlist' and not (value @> to_jsonb(v_email));
  perform public.log_audit('admin.preauthorised', 'setting', null, jsonb_build_object('email', v_email));
  return 'preauthorised';
end $$;

create or replace function public.admin_revoke_admin(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot remove your own admin access'; end if;
  update public.profiles set role = 'student' where id = p_user and role = 'admin' returning email into v_email;
  if not found then raise exception 'That user is not an administrator'; end if;
  perform public.log_audit('admin.revoked', 'profile', p_user, jsonb_build_object('email', v_email));
end $$;

-- Admin: change an allow-listed setting
create or replace function public.admin_update_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_key not in ('student_email_domain', 'mentor_email_domains', 'allow_public_portfolios', 'reminder_days_before_deadline') then
    raise exception 'That setting cannot be changed here';
  end if;
  update public.app_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  perform public.log_audit('setting.updated', 'setting', null, jsonb_build_object('key', p_key, 'value', p_value));
end $$;

-- One-time bootstrap: run from the SQL editor (no JWT). Not callable by app users.
create or replace function public.bootstrap_first_admin(p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare v_email text := lower(btrim(p_email)); v_id uuid;
begin
  if auth.uid() is not null then raise exception 'Run this from the Supabase SQL editor'; end if;
  select id into v_id from public.profiles where email = v_email;
  if v_id is not null then
    update public.profiles set role = 'admin', approval_status = 'approved', is_active = true where id = v_id;
    return 'promoted existing user';
  end if;
  update public.app_settings set value = value || to_jsonb(v_email), updated_at = now()
   where key = 'admin_email_allowlist' and not (value @> to_jsonb(v_email));
  return 'e-mail allow-listed: create this user in Authentication → Users and they become admin automatically';
end $$;

-- Admin: publish an announcement and fan out in-app notifications
create or replace function public.publish_announcement(
  p_title text, p_body text, p_audience text,
  p_branches text[] default '{}', p_domains text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; r record; v_count int := 0;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_audience not in ('everyone', 'students', 'mentors', 'branches', 'domains') then
    raise exception 'Invalid audience';
  end if;
  if p_audience = 'branches' and coalesce(array_length(p_branches, 1), 0) = 0 then
    raise exception 'Choose at least one branch';
  end if;
  if p_audience = 'domains' and coalesce(array_length(p_domains, 1), 0) = 0 then
    raise exception 'Choose at least one group';
  end if;

  insert into public.announcements (author_id, title, body, audience, target_branches, target_domains)
  values (auth.uid(), btrim(p_title), btrim(p_body), p_audience,
          case when p_audience = 'branches' then p_branches else '{}' end,
          case when p_audience = 'domains' then p_domains else '{}' end)
  returning id into v_id;

  for r in
    select p.id from public.profiles p
     where p.is_active and p.role <> 'admin' and (
       p_audience = 'everyone'
       or (p_audience = 'students' and p.role = 'student')
       or (p_audience = 'mentors'  and p.role = 'mentor')
       or (p_audience = 'branches' and p.role = 'student'
           and lower(btrim(p.branch)) = any (select lower(btrim(x)) from unnest(p_branches) x))
       or (p_audience = 'domains' and p.role = 'student' and exists (
             select 1 from public.student_internships i
              where i.student_id = p.id
                and lower(btrim(i.domain)) = any (select lower(btrim(x)) from unnest(p_domains) x))))
  loop
    perform public.notify_user(r.id, 'announcement', btrim(p_title), left(btrim(p_body), 160),
      case (select role from public.profiles where id = r.id)
        when 'mentor' then '/mentor/announcements' else '/student/announcements' end);
    v_count := v_count + 1;
  end loop;

  perform public.log_audit('announcement.published', 'announcement', v_id,
    jsonb_build_object('audience', p_audience, 'recipients', v_count, 'title', p_title));
  return v_id;
end $$;

-- Student: turn public portfolio sharing on/off (needs explicit opt-in + college policy)
create or replace function public.set_portfolio_sharing(p_enabled boolean, p_regenerate boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_allowed boolean; v_token uuid;
begin
  if public.my_role() is distinct from 'student' then raise exception 'Students only'; end if;
  select coalesce((value)::boolean, false) into v_allowed from public.app_settings where key = 'allow_public_portfolios';
  if p_enabled and not coalesce(v_allowed, false) then
    raise exception 'Public portfolio sharing is not enabled by the college';
  end if;
  update public.profiles
     set portfolio_shared = p_enabled,
         portfolio_token = case when p_enabled and (portfolio_token is null or p_regenerate)
                                then gen_random_uuid() else portfolio_token end
   where id = auth.uid()
  returning portfolio_token into v_token;
  perform public.log_audit(case when p_enabled then 'portfolio.shared' else 'portfolio.unshared' end,
    'profile', auth.uid(), '{}'::jsonb);
  return v_token;
end $$;

-- Public (opt-in) portfolio: limited fields only; no documents, feedback or roll number.
create or replace function public.get_public_portfolio(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_allowed boolean; p public.profiles%rowtype; i public.student_internships%rowtype; v jsonb;
begin
  select coalesce((value)::boolean, false) into v_allowed from public.app_settings where key = 'allow_public_portfolios';
  if not coalesce(v_allowed, false) then return null; end if;
  select * into p from public.profiles
   where portfolio_token = p_token and portfolio_shared and role = 'student' and is_active;
  if not found then return null; end if;
  select * into i from public.student_internships where student_id = p.id;
  v := jsonb_build_object(
    'student', jsonb_build_object('full_name', p.full_name, 'branch', p.branch),
    'internship', case when i.id is null then null else jsonb_build_object(
        'company_name', i.company_name, 'domain', i.domain, 'start_date', i.start_date, 'end_date', i.end_date) end,
    'skills', coalesce((select jsonb_agg(w.skills_learned order by w.month_no, w.week_no)
                          from public.weekly_updates w
                         where w.student_id = p.id and w.status = 'reviewed' and btrim(w.skills_learned) <> ''), '[]'::jsonb),
    'achievements', coalesce((select jsonb_agg(jsonb_build_object(
                          'title', a.title, 'category', a.category, 'organisation', a.organisation,
                          'achieved_on', a.achieved_on, 'description', a.description) order by a.achieved_on desc)
                          from public.achievements a
                         where a.student_id = p.id and a.verification_status = 'verified'), '[]'::jsonb));
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Deadline reminders.  Per-student version is callable by the student;
-- the all-students version is for pg_cron / a scheduled Edge Function.
-- ---------------------------------------------------------------------
create or replace function public.generate_deadline_reminders(p_student uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare r record; v_days int; n int := 0;
begin
  select coalesce((value #>> '{}')::int, 2) into v_days from public.app_settings where key = 'reminder_days_before_deadline';
  v_days := coalesce(v_days, 2);
  for r in
    select i.student_id, i.id as internship_id, i.start_date, s.k,
           public.weekly_deadline(i.start_date, (s.k - 1) / 4 + 1, (s.k - 1) % 4 + 1) as due
      from public.student_internships i
      join public.profiles p on p.id = i.student_id and p.is_active
      cross join lateral generate_series(1, greatest(1, round(((i.end_date - i.start_date) + 1) / 30.0)::int) * 4) as s(k)
     where (p_student is null or i.student_id = p_student)
       and (i.start_date + s.k * 7 - 1) between current_date and current_date + v_days
       and not exists (
             select 1 from public.weekly_updates w
              where w.internship_id = i.id and ((w.month_no - 1) * 4 + w.week_no) = s.k and w.status <> 'draft')
  loop
    perform public.notify_user(r.student_id, 'deadline_reminder', 'Weekly update due soon',
      'Month ' || ((r.k - 1) / 4 + 1) || ', Week ' || ((r.k - 1) % 4 + 1) || ' is due on ' || to_char(r.due, 'DD Mon YYYY') || '.',
      '/student/weekly', 'deadline:' || r.internship_id || ':' || r.k);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.refresh_my_deadline_reminders()
returns int language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'student' then return 0; end if;
  return public.generate_deadline_reminders(auth.uid());
end $$;
