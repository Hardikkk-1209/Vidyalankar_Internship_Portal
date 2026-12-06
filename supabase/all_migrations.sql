-- ===== 0001_schema.sql =====
-- =====================================================================
-- VIT Internship & Student Achievement Portal
-- 0001 · Core relational schema (tables, constraints, indexes)
-- Functions/triggers: 0002 · RLS & grants: 0003 · Storage: 0004 · Views/analytics: 0005
-- =====================================================================

create type public.user_role as enum ('student', 'mentor', 'admin');

-- ---------------------------------------------------------------------
-- Application settings (key/value). Written only through admin RPCs.
-- ---------------------------------------------------------------------
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

insert into public.app_settings (key, value) values
  ('student_email_domain',         '"vit.edu.in"'),
  ('mentor_email_domains',         '["vit.edu.in"]'),
  ('admin_email_allowlist',        '[]'),
  ('allow_public_portfolios',      'false'),
  ('reminder_days_before_deadline','2')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 1. profiles  (one row per auth user, created by trigger on auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id                           uuid primary key references auth.users (id) on delete cascade,
  role                         public.user_role not null default 'student',
  email                        text not null unique check (email = lower(email)),
  full_name                    text not null default '',
  branch                       text,
  roll_number                  text,               -- text on purpose: keeps leading zeros
  department                   text,
  faculty_id                   text,
  phone                        text,
  approval_status              text not null default 'approved'
                                 check (approval_status in ('pending', 'approved', 'rejected')),
  approval_note                text,
  is_active                    boolean not null default true,
  internship_profile_completed boolean not null default false,
  portfolio_shared             boolean not null default false,
  portfolio_token              uuid unique,
  notification_prefs           jsonb not null default '{"email_reminders": false}'::jsonb,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now()
);
create index profiles_role_idx        on public.profiles (role);
create index profiles_branch_idx      on public.profiles (lower(btrim(branch)));
create index profiles_roll_idx        on public.profiles (roll_number);
create index profiles_approval_idx    on public.profiles (approval_status) where role = 'mentor';

-- ---------------------------------------------------------------------
-- 2. student_internships  (every internship has exactly one student owner)
-- ---------------------------------------------------------------------
create table public.student_internships (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null unique references public.profiles (id) on delete cascade,
  company_name  text not null check (length(btrim(company_name)) between 1 and 200),
  domain        text not null check (length(btrim(domain)) between 1 and 200),
  mentor_name   text not null check (length(btrim(mentor_name)) between 1 and 200),
  mentor_email  text not null check (mentor_email = lower(mentor_email)),
  start_date    date not null,
  end_date      date not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint internship_dates_ok check (end_date >= start_date),
  constraint internship_id_student_uniq unique (id, student_id)
);
create index student_internships_company_idx on public.student_internships (lower(btrim(company_name)));
create index student_internships_domain_idx  on public.student_internships (lower(btrim(domain)));
create index student_internships_mentor_email_idx on public.student_internships (mentor_email);
create index student_internships_dates_idx   on public.student_internships (start_date, end_date);

-- ---------------------------------------------------------------------
-- 3. mentor_assignments  (every active assignment references a real mentor)
-- ---------------------------------------------------------------------
create table public.mentor_assignments (
  id                     uuid primary key default gen_random_uuid(),
  student_id             uuid not null references public.profiles (id) on delete cascade,
  mentor_id              uuid references public.profiles (id) on delete restrict,
  requested_mentor_email text,
  requested_mentor_name  text,
  status                 text not null check (status in ('active', 'pending', 'ended')),
  source                 text not null default 'auto' check (source in ('auto', 'admin')),
  assigned_by            uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  ended_at               timestamptz,
  -- pending rows wait for admin approval and have no mentor yet; all others must have one
  constraint assignment_mentor_required check (
    (status = 'pending' and mentor_id is null) or (status <> 'pending' and mentor_id is not null)
  )
);
create unique index mentor_assignments_one_open_per_student
  on public.mentor_assignments (student_id) where status in ('active', 'pending');
create index mentor_assignments_mentor_idx on public.mentor_assignments (mentor_id) where status = 'active';
create index mentor_assignments_pending_email_idx on public.mentor_assignments (requested_mentor_email) where status = 'pending';

-- ---------------------------------------------------------------------
-- 4. weekly_updates  (4 per internship month; one row per internship+month+week)
-- ---------------------------------------------------------------------
create table public.weekly_updates (
  id               uuid primary key default gen_random_uuid(),
  internship_id    uuid not null,
  student_id       uuid not null,
  month_no         int  not null check (month_no >= 1),
  week_no          int  not null check (week_no between 1 and 4),
  work_completed   text not null default '',
  tasks_performed  text not null default '',
  skills_learned   text not null default '',
  challenges       text not null default '',
  status           text not null default 'draft'
                     check (status in ('draft', 'pending_review', 'reviewed', 'needs_revision')),
  revision_no      int  not null default 0,        -- number of times submitted
  late             boolean not null default false,
  submitted_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- the internship must belong to the same student
  constraint weekly_internship_owner_fk
    foreign key (internship_id, student_id)
    references public.student_internships (id, student_id) on delete cascade,
  -- lets the API embed the student's profile in queries
  constraint weekly_student_fk foreign key (student_id) references public.profiles (id) on delete cascade,
  -- prevent duplicate weekly submissions
  constraint weekly_unique_slot unique (internship_id, month_no, week_no)
);
create index weekly_updates_student_idx on public.weekly_updates (student_id, status);
create index weekly_updates_status_idx  on public.weekly_updates (status, submitted_at desc);

-- Immutable snapshot of every submission (so edits after revision never overwrite history)
create table public.weekly_update_revisions (
  id                uuid primary key default gen_random_uuid(),
  weekly_update_id  uuid not null references public.weekly_updates (id) on delete cascade,
  revision_no       int  not null,
  work_completed    text not null,
  tasks_performed   text not null,
  skills_learned    text not null,
  challenges        text not null,
  submitted_at      timestamptz not null default now(),
  unique (weekly_update_id, revision_no)
);

-- ---------------------------------------------------------------------
-- 5. achievements  (certificates and other accomplishments outside weekly reports)
-- ---------------------------------------------------------------------
create table public.achievements (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references public.profiles (id) on delete cascade,
  title               text not null check (length(btrim(title)) between 1 and 200),
  category            text not null check (category in (
                        'internship_completion', 'online_course', 'workshop', 'hackathon',
                        'competition', 'research_publication', 'technical_project',
                        'extracurricular', 'other')),
  organisation        text not null default '' check (length(organisation) <= 200),
  achieved_on         date not null,
  description         text not null default '' check (length(description) <= 4000),
  verification_status text not null default 'pending'
                        check (verification_status in ('pending', 'verified', 'rejected', 'clarification')),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index achievements_student_idx  on public.achievements (student_id, created_at desc);
create index achievements_status_idx   on public.achievements (verification_status);
create index achievements_category_idx on public.achievements (category);

-- ---------------------------------------------------------------------
-- 6. uploaded_files  (metadata for objects in private storage buckets)
-- ---------------------------------------------------------------------
create table public.uploaded_files (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles (id) on delete cascade,
  bucket            text not null check (bucket in ('student-certificates', 'weekly-submissions', 'achievement-documents')),
  path              text not null,
  original_name     text not null check (length(original_name) between 1 and 255),
  mime_type         text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes        bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  kind              text not null check (kind in ('supporting', 'certificate', 'achievement', 'internship_doc')),
  weekly_update_id  uuid references public.weekly_updates (id) on delete cascade,
  achievement_id    uuid references public.achievements (id) on delete cascade,
  internship_id     uuid references public.student_internships (id) on delete cascade,
  created_at        timestamptz not null default now(),
  unique (bucket, path),
  constraint file_single_parent check (num_nonnulls(weekly_update_id, achievement_id, internship_id) = 1),
  constraint file_kind_matches_parent check (
    (weekly_update_id is not null and kind in ('supporting', 'certificate')) or
    (achievement_id   is not null and kind = 'achievement') or
    (internship_id    is not null and kind = 'internship_doc')
  )
);
create index uploaded_files_owner_idx   on public.uploaded_files (owner_id);
create index uploaded_files_weekly_idx  on public.uploaded_files (weekly_update_id) where weekly_update_id is not null;
create index uploaded_files_achv_idx    on public.uploaded_files (achievement_id)   where achievement_id is not null;
create index uploaded_files_intern_idx  on public.uploaded_files (internship_id)    where internship_id is not null;

-- ---------------------------------------------------------------------
-- 7. mentor_reviews  (append-only history: one row per decision)
-- ---------------------------------------------------------------------
create table public.mentor_reviews (
  id                uuid primary key default gen_random_uuid(),
  mentor_id         uuid not null references public.profiles (id) on delete restrict,
  student_id        uuid not null references public.profiles (id) on delete cascade,
  weekly_update_id  uuid references public.weekly_updates (id) on delete cascade,
  achievement_id    uuid references public.achievements (id) on delete cascade,
  revision_no       int,
  status            text not null check (status in ('reviewed', 'needs_revision', 'verified', 'rejected', 'clarification')),
  feedback          text check (feedback is null or length(feedback) <= 4000),
  created_at        timestamptz not null default now(),
  constraint review_single_target check (num_nonnulls(weekly_update_id, achievement_id) = 1)
);
create index mentor_reviews_weekly_idx  on public.mentor_reviews (weekly_update_id, created_at desc);
create index mentor_reviews_achv_idx    on public.mentor_reviews (achievement_id, created_at desc);
create index mentor_reviews_mentor_idx  on public.mentor_reviews (mentor_id, created_at desc);
create index mentor_reviews_student_idx on public.mentor_reviews (student_id, created_at desc);

-- ---------------------------------------------------------------------
-- 8. announcements
-- ---------------------------------------------------------------------
create table public.announcements (
  id              uuid primary key default gen_random_uuid(),
  author_id       uuid not null references public.profiles (id) on delete restrict,
  title           text not null check (length(btrim(title)) between 1 and 200),
  body            text not null check (length(btrim(body)) between 1 and 8000),
  audience        text not null check (audience in ('everyone', 'students', 'mentors', 'branches', 'domains')),
  target_branches text[] not null default '{}',
  target_domains  text[] not null default '{}',
  is_published    boolean not null default true,
  published_at    timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create index announcements_published_idx on public.announcements (published_at desc);

-- ---------------------------------------------------------------------
-- 9. notifications  (in-app; designed so e-mail delivery can read this table later)
-- ---------------------------------------------------------------------
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  type         text not null,
  title        text not null,
  body         text,
  link         text,
  is_read      boolean not null default false,
  dedupe_key   text,
  emailed_at   timestamptz,          -- reserved for a future e-mail worker
  created_at   timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, is_read, created_at desc);
create unique index notifications_dedupe_idx on public.notifications (user_id, dedupe_key) where dedupe_key is not null;

-- ---------------------------------------------------------------------
-- 10. audit_logs  (insert-only through SECURITY DEFINER functions)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references public.profiles (id) on delete set null,
  action       text not null,
  entity_type  text not null,
  entity_id    uuid,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx   on public.audit_logs (actor_id, created_at desc);
create index audit_logs_entity_idx  on public.audit_logs (entity_type, entity_id);


-- ===== 0002_functions.sql =====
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


-- ===== 0003_rls.sql =====
-- =====================================================================
-- 0003 · Row Level Security, table privileges and function privileges
-- Principle: deny by default.  Students → own rows.  Mentors → rows of
-- students with an ACTIVE assignment to them.  Admins → college-wide.
-- Supabase grants broad default privileges to anon/authenticated, so we
-- REVOKE everything first and then grant the minimum.
-- =====================================================================

alter table public.app_settings            enable row level security;
alter table public.profiles                enable row level security;
alter table public.student_internships     enable row level security;
alter table public.mentor_assignments      enable row level security;
alter table public.weekly_updates          enable row level security;
alter table public.weekly_update_revisions enable row level security;
alter table public.achievements            enable row level security;
alter table public.uploaded_files          enable row level security;
alter table public.mentor_reviews          enable row level security;
alter table public.announcements           enable row level security;
alter table public.notifications           enable row level security;
alter table public.audit_logs              enable row level security;

-- ---------------------------------------------------------------------
-- Reset privileges, then grant minimum
-- ---------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.app_settings, public.mentor_assignments, public.weekly_update_revisions,
                public.mentor_reviews, public.audit_logs to authenticated;
grant select on public.profiles, public.student_internships, public.weekly_updates,
                public.achievements, public.uploaded_files, public.announcements,
                public.notifications to authenticated;

-- Users can edit only descriptive columns of their profile; role / approval / active are RPC-only.
grant update (full_name, branch, roll_number, department, faculty_id, phone, notification_prefs)
  on public.profiles to authenticated;

grant insert (student_id, company_name, domain, mentor_name, mentor_email, start_date, end_date)
  on public.student_internships to authenticated;
grant update (company_name, domain, mentor_name, mentor_email, start_date, end_date)
  on public.student_internships to authenticated;

grant insert (internship_id, student_id, month_no, week_no, work_completed, tasks_performed,
              skills_learned, challenges, status)
  on public.weekly_updates to authenticated;
grant update (work_completed, tasks_performed, skills_learned, challenges, status)
  on public.weekly_updates to authenticated;
grant delete on public.weekly_updates to authenticated;

grant insert (student_id, title, category, organisation, achieved_on, description)
  on public.achievements to authenticated;
grant update (title, category, organisation, achieved_on, description)
  on public.achievements to authenticated;
grant delete on public.achievements to authenticated;

grant insert (owner_id, bucket, path, original_name, mime_type, size_bytes, kind,
              weekly_update_id, achievement_id, internship_id)
  on public.uploaded_files to authenticated;
grant delete on public.uploaded_files to authenticated;

grant update (title, body) on public.announcements to authenticated;
grant delete on public.announcements to authenticated;

grant update (is_read) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;

-- ---------------------------------------------------------------------
-- Account kill-switch: disabled users lose all access (RESTRICTIVE policies)
-- ---------------------------------------------------------------------
create policy active_only on public.profiles                as restrictive for all to authenticated
  using (id = auth.uid() or public.is_account_active());
create policy active_only on public.app_settings            as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.student_internships     as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.mentor_assignments      as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.weekly_updates          as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.weekly_update_revisions as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.achievements            as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.uploaded_files          as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.mentor_reviews          as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.announcements           as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.notifications           as restrictive for all to authenticated using (public.is_account_active());
create policy active_only on public.audit_logs              as restrictive for all to authenticated using (public.is_account_active());

-- ---------------------------------------------------------------------
-- app_settings: everyone signed-in reads, except the admin allow-list
-- ---------------------------------------------------------------------
create policy settings_read on public.app_settings for select to authenticated
  using (key <> 'admin_email_allowlist' or public.is_admin());

-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_select_admin on public.profiles for select to authenticated using (public.is_admin());
create policy profiles_select_mentor on public.profiles for select to authenticated
  using (role = 'student' and public.is_mentor_of(id));
create policy profiles_select_my_mentor on public.profiles for select to authenticated
  using (role = 'mentor' and public.is_my_mentor(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- student_internships
-- ---------------------------------------------------------------------
create policy internships_select_own on public.student_internships for select to authenticated using (student_id = auth.uid());
create policy internships_select_mentor on public.student_internships for select to authenticated using (public.is_mentor_of(student_id));
create policy internships_select_admin on public.student_internships for select to authenticated using (public.is_admin());
create policy internships_insert_own on public.student_internships for insert to authenticated
  with check (student_id = auth.uid() and public.my_role() = 'student');
create policy internships_update_own on public.student_internships for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy internships_update_admin on public.student_internships for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- mentor_assignments (read-only for clients; written by RPC/triggers)
-- ---------------------------------------------------------------------
create policy assignments_select_student on public.mentor_assignments for select to authenticated using (student_id = auth.uid());
create policy assignments_select_mentor on public.mentor_assignments for select to authenticated
  using (mentor_id = auth.uid() and public.is_approved_mentor());
create policy assignments_select_admin on public.mentor_assignments for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- weekly_updates
-- ---------------------------------------------------------------------
create policy weekly_select_own on public.weekly_updates for select to authenticated using (student_id = auth.uid());
create policy weekly_select_mentor on public.weekly_updates for select to authenticated
  using (status <> 'draft' and public.is_mentor_of(student_id));
create policy weekly_select_admin on public.weekly_updates for select to authenticated using (public.is_admin());
create policy weekly_insert_own on public.weekly_updates for insert to authenticated
  with check (student_id = auth.uid() and public.my_role() = 'student'
              and status in ('draft', 'pending_review'));
-- Students may edit only drafts or work the mentor sent back, and can never mark it reviewed.
create policy weekly_update_own on public.weekly_updates for update to authenticated
  using (student_id = auth.uid() and status in ('draft', 'needs_revision'))
  with check (student_id = auth.uid() and status in ('draft', 'pending_review', 'needs_revision'));
create policy weekly_delete_own_draft on public.weekly_updates for delete to authenticated
  using (student_id = auth.uid() and status = 'draft');

create policy revisions_select on public.weekly_update_revisions for select to authenticated
  using (exists (select 1 from public.weekly_updates w where w.id = weekly_update_id));   -- inherits weekly_updates RLS

-- ---------------------------------------------------------------------
-- achievements
-- ---------------------------------------------------------------------
create policy achv_select_own on public.achievements for select to authenticated using (student_id = auth.uid());
create policy achv_select_mentor on public.achievements for select to authenticated using (public.is_mentor_of(student_id));
create policy achv_select_admin on public.achievements for select to authenticated using (public.is_admin());
create policy achv_insert_own on public.achievements for insert to authenticated
  with check (student_id = auth.uid() and public.my_role() = 'student');
create policy achv_update_own on public.achievements for update to authenticated
  using (student_id = auth.uid() and verification_status <> 'verified')
  with check (student_id = auth.uid() and verification_status = 'pending');
create policy achv_delete_own on public.achievements for delete to authenticated
  using (student_id = auth.uid() and verification_status <> 'verified');

-- ---------------------------------------------------------------------
-- uploaded_files
-- ---------------------------------------------------------------------
create policy files_select_own on public.uploaded_files for select to authenticated using (owner_id = auth.uid());
create policy files_select_admin on public.uploaded_files for select to authenticated using (public.is_admin());
create policy files_select_mentor on public.uploaded_files for select to authenticated
  using (public.is_mentor_of(owner_id)
         and (weekly_update_id is null
              or exists (select 1 from public.weekly_updates w where w.id = weekly_update_id and w.status <> 'draft')));
create policy files_insert_own on public.uploaded_files for insert to authenticated
  with check (owner_id = auth.uid() and public.my_role() = 'student');
-- Files attached to submissions under review, or to verified certificates, are preserved.
create policy files_delete_own on public.uploaded_files for delete to authenticated
  using (owner_id = auth.uid()
         and (weekly_update_id is null or exists (
               select 1 from public.weekly_updates w where w.id = weekly_update_id and w.status in ('draft', 'needs_revision')))
         and (achievement_id is null or exists (
               select 1 from public.achievements a where a.id = achievement_id and a.verification_status <> 'verified')));

-- ---------------------------------------------------------------------
-- mentor_reviews (append-only: no insert/update/delete from clients)
-- ---------------------------------------------------------------------
create policy reviews_select_student on public.mentor_reviews for select to authenticated using (student_id = auth.uid());
create policy reviews_select_mentor on public.mentor_reviews for select to authenticated
  using (mentor_id = auth.uid() or public.is_mentor_of(student_id));
create policy reviews_select_admin on public.mentor_reviews for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- announcements
-- ---------------------------------------------------------------------
create or replace function public.can_see_announcement(p_audience text, p_branches text[], p_domains text[])
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then true
    when p_audience = 'everyone' then public.my_role() is not null
    when p_audience = 'students' then public.my_role() = 'student'
    when p_audience = 'mentors'  then public.my_role() = 'mentor'
    when p_audience = 'branches' then exists (
      select 1 from public.profiles p
       where p.id = auth.uid() and p.role = 'student'
         and lower(btrim(p.branch)) = any (select lower(btrim(x)) from unnest(p_branches) x))
    when p_audience = 'domains' then exists (
      select 1 from public.student_internships i
       where i.student_id = auth.uid()
         and lower(btrim(i.domain)) = any (select lower(btrim(x)) from unnest(p_domains) x))
    else false end
$$;

create policy announcements_select on public.announcements for select to authenticated
  using (public.can_see_announcement(audience, target_branches, target_domains)
         and (is_published or public.is_admin()));
create policy announcements_update_admin on public.announcements for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy announcements_delete_admin on public.announcements for delete to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------
create policy notifications_select_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete_own on public.notifications for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- audit_logs (admins read; nobody writes directly)
-- ---------------------------------------------------------------------
create policy audit_select_admin on public.audit_logs for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- Function privileges: nothing is executable by anon/public unless listed.
-- ---------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- helpers referenced by RLS policies (policies run with the caller's rights)
grant execute on function
  public.is_account_active(), public.my_role(), public.is_admin(), public.is_approved_mentor(),
  public.is_mentor_of(uuid), public.is_my_mentor(uuid),
  public.can_see_announcement(text, text[], text[]),
  public.weekly_deadline(date, int, int), public.academic_year(date)
  to authenticated;

-- RPCs the app calls (each re-validates the caller's role internally)
grant execute on function
  public.review_weekly_update(uuid, text, text),
  public.review_achievement(uuid, text, text),
  public.admin_review_mentor(uuid, boolean, text),
  public.admin_assign_mentor(uuid, uuid),
  public.admin_set_account_active(uuid, boolean),
  public.admin_authorize_admin(text),
  public.admin_revoke_admin(uuid),
  public.admin_update_setting(text, jsonb),
  public.publish_announcement(text, text, text, text[], text[]),
  public.set_portfolio_sharing(boolean, boolean),
  public.refresh_my_deadline_reminders()
  to authenticated;

-- opt-in public portfolio page is intentionally readable without login
grant execute on function public.get_public_portfolio(uuid) to anon, authenticated;


-- ===== 0004_storage.sql =====
-- =====================================================================
-- 0004 · Private storage buckets + storage RLS
-- Object path convention:  <student_uuid>/<random>-<file name>
-- Buckets are PRIVATE; the app reads files only through short-lived signed URLs,
-- which Supabase issues only if the SELECT policy below allows the caller.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('student-certificates',  'student-certificates',  false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']),
  ('weekly-submissions',    'weekly-submissions',    false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']),
  ('achievement-documents', 'achievement-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.storage_owner(p_name text)
returns uuid language sql immutable as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
              then split_part(p_name, '/', 1)::uuid end
$$;
grant execute on function public.storage_owner(text) to authenticated;

-- disabled accounts cannot touch files
create policy vit_active_only on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('student-certificates', 'weekly-submissions', 'achievement-documents')
         or public.is_account_active());

-- Students upload only into their own folder.
create policy vit_files_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('student-certificates', 'weekly-submissions', 'achievement-documents')
              and public.my_role() = 'student'
              and public.storage_owner(name) = auth.uid());

-- Read: owner, any admin, or a mentor who can see the matching uploaded_files row
-- (that subquery runs under the caller's RLS, so assignment rules apply automatically).
create policy vit_files_select on storage.objects for select to authenticated
  using (bucket_id in ('student-certificates', 'weekly-submissions', 'achievement-documents')
         and (public.storage_owner(name) = auth.uid()
              or public.is_admin()
              or exists (select 1 from public.uploaded_files f where f.bucket = bucket_id and f.path = name)));

-- Delete: only the owner, and only once the metadata row is gone (rows of locked files can't be deleted).
create policy vit_files_delete on storage.objects for delete to authenticated
  using (bucket_id in ('student-certificates', 'weekly-submissions', 'achievement-documents')
         and public.storage_owner(name) = auth.uid()
         and not exists (select 1 from public.uploaded_files f where f.bucket = bucket_id and f.path = name));
-- No UPDATE policy: stored originals are immutable.


-- ===== 0005_views_analytics.sql =====
-- =====================================================================
-- 0005 · Directory view (RLS-aware) and admin analytics RPCs
-- =====================================================================

-- One row per student with internship, mentor and submission progress.
-- security_invoker => the caller's RLS applies: a student sees themself,
-- a mentor sees only assigned students, an admin sees everyone.
create or replace view public.student_directory with (security_invoker = true) as
select
  p.id                           as student_id,
  p.email,
  p.full_name,
  p.branch,
  p.roll_number,
  p.is_active,
  p.internship_profile_completed,
  p.created_at                   as registered_at,
  i.id                           as internship_id,
  i.company_name,
  i.domain,
  i.start_date,
  i.end_date,
  i.mentor_name                  as requested_mentor_name,
  i.mentor_email                 as requested_mentor_email,
  public.academic_year(i.start_date) as academic_year,
  case when i.id is null then null
       when current_date < i.start_date then 'upcoming'
       when current_date > i.end_date   then 'completed'
       else 'active' end         as internship_status,
  (greatest(1, round(((i.end_date - i.start_date) + 1) / 30.0))::int * 4) as weeks_total,
  a.status                       as assignment_status,
  a.mentor_id,
  m.full_name                    as mentor_name,
  m.email                        as mentor_email,
  coalesce(w.submitted, 0)       as weeks_submitted,
  coalesce(w.reviewed, 0)        as weeks_reviewed,
  coalesce(w.pending, 0)         as pending_reviews,
  coalesce(w.revision, 0)        as needs_revision,
  case when i.id is null then 0 else greatest(0,
    least(greatest(1, round(((i.end_date - i.start_date) + 1) / 30.0))::int * 4,
          greatest(0, (current_date - i.start_date) / 7)) - coalesce(w.submitted_due, 0))::int end as overdue
from public.profiles p
left join public.student_internships i on i.student_id = p.id
left join public.mentor_assignments a  on a.student_id = p.id and a.status in ('active', 'pending')
left join public.profiles m            on m.id = a.mentor_id
left join lateral (
  select count(*) filter (where u.status <> 'draft')               as submitted,
         count(*) filter (where u.status = 'reviewed')              as reviewed,
         count(*) filter (where u.status = 'pending_review')        as pending,
         count(*) filter (where u.status = 'needs_revision')        as revision,
         count(*) filter (where u.status <> 'draft'
                            and ((u.month_no - 1) * 4 + u.week_no) <= greatest(0, (current_date - i.start_date) / 7)) as submitted_due
    from public.weekly_updates u
   where u.internship_id = i.id
) w on true
where p.role = 'student';

grant select on public.student_directory to authenticated;

-- ---------------------------------------------------------------------
-- Admin overview numbers
-- ---------------------------------------------------------------------
create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return jsonb_build_object(
    'students',             (select count(*) from public.profiles where role = 'student'),
    'mentors',              (select count(*) from public.profiles where role = 'mentor' and approval_status = 'approved'),
    'pending_mentors',      (select count(*) from public.profiles where role = 'mentor' and approval_status = 'pending'),
    'pending_assignments',  (select count(*) from public.mentor_assignments where status = 'pending'),
    'active_internships',   (select count(*) from public.student_internships where current_date between start_date and end_date),
    'completed_internships',(select count(*) from public.student_internships where end_date < current_date),
    'upcoming_internships', (select count(*) from public.student_internships where start_date > current_date),
    'achievements',         (select count(*) from public.achievements),
    'certificates',         (select count(*) from public.uploaded_files where kind in ('certificate', 'achievement')),
    'pending_reviews',      (select count(*) from public.weekly_updates where status = 'pending_review')
                          + (select count(*) from public.achievements where verification_status = 'pending'),
    'submissions_trend', (
      select coalesce(jsonb_agg(jsonb_build_object('label', to_char(ws, 'DD Mon'), 'value', c) order by ws), '[]'::jsonb)
        from (
          select g.ws, (select count(*) from public.weekly_updates u
                         where u.submitted_at >= g.ws and u.submitted_at < g.ws + interval '7 days') as c
            from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') as g(ws)
        ) t)
  );
end $$;

-- ---------------------------------------------------------------------
-- College analytics (optional branch / academic-year filters)
-- ---------------------------------------------------------------------
create or replace function public.analytics_summary(p_branch text default null, p_year text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  with base as (
    select * from public.student_directory d
     where d.internship_id is not null
       and (p_branch is null or lower(btrim(d.branch)) = lower(btrim(p_branch)))
       and (p_year   is null or d.academic_year = p_year)
  )
  select jsonb_build_object(
    'by_branch', (select coalesce(jsonb_agg(jsonb_build_object('label', l, 'value', c) order by c desc), '[]'::jsonb)
                    from (select initcap(lower(btrim(coalesce(nullif(branch, ''), 'Unspecified')))) as l, count(*) as c
                            from base group by 1) t),
    'by_company', (select coalesce(jsonb_agg(jsonb_build_object('label', l, 'value', c) order by c desc), '[]'::jsonb)
                     from (select initcap(lower(btrim(company_name))) as l, count(*) as c
                             from base group by 1 order by 2 desc limit 12) t),
    'by_domain', (select coalesce(jsonb_agg(jsonb_build_object('label', l, 'value', c) order by c desc), '[]'::jsonb)
                    from (select initcap(lower(btrim(domain))) as l, count(*) as c
                            from base group by 1 order by 2 desc limit 12) t),
    'weekly_completion', (select coalesce(jsonb_agg(jsonb_build_object('label', l, 'submitted', s, 'total', t_) order by l), '[]'::jsonb)
                            from (select initcap(lower(btrim(coalesce(nullif(branch, ''), 'Unspecified')))) as l,
                                         sum(weeks_submitted) as s, sum(weeks_total) as t_
                                    from base group by 1) t),
    'certificates_by_month', (select coalesce(jsonb_agg(jsonb_build_object('label', to_char(m, 'Mon YY'), 'value', c) order by m), '[]'::jsonb)
                                from (select date_trunc('month', f.created_at) as m, count(*) as c
                                        from public.uploaded_files f
                                       where f.kind in ('certificate', 'achievement')
                                         and f.created_at > now() - interval '12 months'
                                         and f.owner_id in (select student_id from base)
                                       group by 1) t),
    'achievements_by_category', (select coalesce(jsonb_agg(jsonb_build_object('label', category, 'value', c) order by c desc), '[]'::jsonb)
                                   from (select a.category, count(*) as c from public.achievements a
                                          where a.student_id in (select student_id from base) group by 1) t),
    'mentor_review', (select coalesce(jsonb_agg(jsonb_build_object('label', l, 'reviewed', rv, 'pending', pn) order by pn desc), '[]'::jsonb)
                        from (select coalesce(mentor_name, 'Unassigned') as l,
                                     sum(weeks_reviewed) as rv, sum(pending_reviews) as pn
                                from base group by 1) t),
    'completion', (select coalesce(jsonb_agg(jsonb_build_object('label', s, 'value', c)), '[]'::jsonb)
                     from (select internship_status as s, count(*) as c from base group by 1) t),
    'totals', (select jsonb_build_object(
                 'students', count(*), 'weeks_total', coalesce(sum(weeks_total), 0),
                 'weeks_submitted', coalesce(sum(weeks_submitted), 0),
                 'completed', count(*) filter (where internship_status = 'completed')) from base)
  ) into v;
  return v;
end $$;

revoke all on function public.admin_overview(), public.analytics_summary(text, text) from public, anon, authenticated;
grant execute on function public.admin_overview(), public.analytics_summary(text, text) to authenticated;


-- ===== 0006_realtime.sql =====
-- =====================================================================
-- 0006 · Live notification badge (optional; the app also polls every 45 s)
-- Only runs where the Supabase realtime publication exists.
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;


-- ===== 0007_faculty.sql =====
-- =====================================================================
-- 0007 · Department-wise faculty directory, mentor selection, enforcement
-- Additive: existing internships, assignments and reviews are untouched.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Departments + faculty directory
-- ---------------------------------------------------------------------
create table public.departments (
  code        text primary key check (code = upper(code)),
  name        text not null,
  sort_order  int  not null default 0
);
insert into public.departments (code, name, sort_order) values
  ('INFT', 'Information Technology', 1),
  ('CMPN', 'Computer Engineering', 2),
  ('EXCS', 'Electronics and Computer Science', 3),
  ('EXTC', 'Electronics and Telecommunication', 4),
  ('BIOM', 'Biomedical Engineering', 5);

create table public.faculty (
  id                 uuid primary key default gen_random_uuid(),
  full_name          text not null check (length(btrim(full_name)) between 2 and 120),
  department_code    text not null references public.departments (code) on update cascade,
  designation        text check (designation is null or length(btrim(designation)) <= 120),
  email              text check (email is null or email = lower(btrim(email))),
  profile_id         uuid unique references public.profiles (id) on delete set null,  -- linked mentor login
  is_available       boolean not null default true,
  availability_note  text,
  is_archived        boolean not null default false,   -- "removed", but kept for history
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index faculty_name_dept_uniq on public.faculty (department_code, lower(btrim(full_name))) where not is_archived;
create unique index faculty_email_uniq on public.faculty (email) where email is not null and not is_archived;
create index faculty_dept_idx on public.faculty (department_code) where not is_archived;
create trigger faculty_touch before update on public.faculty
  for each row execute function public.touch_updated_at();

-- Official lists (2026-27)
insert into public.faculty (full_name, department_code, is_available, availability_note)
select n, d, coalesce(a, true), note
from (values
  ('Dr. Vidya Chitre','INFT',null,null), ('Dr. Varsha Bhosale','INFT',null,null), ('Dr. Dilip Motwani','INFT',null,null),
  ('Dr. Sushopti Gawade','INFT',null,null), ('Dr. Santosh Tamboli','INFT',null,null), ('Dr. Rugved Deolekar','INFT',null,null),
  ('Prof. Ajitkumar Khachane','INFT',null,null), ('Dr. Rasika Ransing','INFT',null,null), ('Dr. Shashikant Mahajan','INFT',null,null),
  ('Dr. Digambar Puri','INFT',null,null), ('Dr. Neha Kudu','INFT',null,null), ('Dr. Akshay Loke','INFT',null,null),
  ('Dr. Kanchan Dhuri','INFT',null,null), ('Prof. Debarati Ghosal','INFT',null,null), ('Prof. Deepali Shrikhande','INFT',null,null),
  ('Prof. Bhanu Tekwani','INFT',null,null), ('Prof. Vinita Bhandiwad','INFT',null,null), ('Prof. Shruti Agarwal','INFT',null,null),
  ('Prof. Pallavi Kharat','INFT',null,null), ('Prof. Dhanashree Tamhane','INFT',null,null), ('Prof. Swapnil Gite','INFT',null,null),
  ('Prof. Anuja Parab','INFT',null,null),

  ('Dr. Ravindra Sangle','CMPN',null,null), ('Dr. Umesh Kulkarni','CMPN',null,null), ('Dr. Mandar Sohani','CMPN',null,null),
  ('Dr. Prashant Lokhande','CMPN',null,null), ('Prof. Sachin Deshpande','CMPN',null,null), ('Dr. Kavita Shirsat','CMPN',null,null),
  ('Dr. Sanjeev Dwivedi','CMPN',null,null), ('Dr. Suja Jayachandran','CMPN',null,null), ('Dr. Sneha Annappanavar','CMPN',null,null),
  ('Dr. Suvarna Bhat','CMPN',null,null), ('Dr. Amit Nerurkar','CMPN',null,null), ('Dr. Swapnil Sonawane','CMPN',null,null),
  ('Dr. Prakash Parmar','CMPN',null,null), ('Prof. Pankaj Vanwari','CMPN',null,null), ('Prof. Devendra Pandit','CMPN',null,null),
  ('Dr. Snehal Andhare','CMPN',null,null), ('Prof. Divya Surve','CMPN',null,null), ('Dr. Amit Aylani','CMPN',null,null),
  ('Prof. Mahesh Khandke','CMPN',null,null), ('Prof. Shweta Jaiswar','CMPN',null,null), ('Prof. Shivani Herlekar','CMPN',null,null),

  ('Dr. Arun Chavan','EXCS',null,null), ('Dr. Sangeeta Joshi','EXCS',null,null), ('Dr. Pravin Annadate','EXCS',null,null),
  ('Dr. Nayana Mahajan','EXCS',null,null), ('Dr. Sheetal Patil','EXCS',null,null), ('Dr. Akshatha Bhat','EXCS',null,null),
  ('Dr. Uma Jaishankar','EXCS',null,null), ('Dr. Akhil Masurkar','EXCS',null,null), ('Prof. Pranita Padhye','EXCS',null,null),
  ('Prof. Javed Patel','EXCS',null,null), ('Prof. Amaya Pethe','EXCS',null,null), ('Prof. Rakshak Sood','EXCS',null,null),
  ('Prof. Manoj Suryavanshi','EXCS',null,null), ('Prof. Anuradha Joshi','EXCS',null,null), ('Prof. Rajashree Soman','EXCS',null,null),
  ('Prof. Nisy Mathew','EXCS',null,null), ('Prof. Faiz Rangari','EXCS',null,null),

  ('Dr. Girish Gidaye','EXTC',null,null), ('Dr. Saurabh Mehta','EXTC',null,null), ('Dr. Dhananjay Patel','EXTC',null,null),
  ('Dr. Sheetal Mapare','EXTC',null,null), ('Dr. Ganesh Raghtate','EXTC',null,null), ('Dr. Anand Tripathi','EXTC',null,null),
  ('Dr. Vaibhav Pandit','EXTC',null,null), ('Dr. Atul Oak','EXTC',null,null), ('Dr. Dattatray Bade','EXTC',null,null),
  ('Prof. Pravin Patil','EXTC',null,null), ('Prof. Vijay Purohit','EXTC',null,null), ('Prof. Santosh Jagtap','EXTC',null,null),
  ('Prof. Vibha Wali','EXTC',null,null), ('Prof. Beena Ballal','EXTC',null,null), ('Prof. Vaibhav Kshirsagar','EXTC',null,null),
  ('Prof. Satendra Mane','EXTC',null,null), ('Prof. Swapnil Ashtekar','EXTC',null,null), ('Prof. Amey Revandkar','EXTC',null,null),
  ('Prof. Harshada Rajale','EXTC',false,'On long leave'), ('Prof. Tejal Page','EXTC',false,'Visiting faculty'),
  ('Prof. Vaishali Patil','EXTC',null,null),

  ('Dr. Gajanan Nagare','BIOM',null,null), ('Prof. Geetha Narayanan','BIOM',null,null), ('Dr. Arati Kane','BIOM',null,null),
  ('Prof. Suvarna Udgire','BIOM',null,null), ('Prof. Bhavika Khatri','BIOM',null,null), ('Prof. Arunkumar Ram','BIOM',null,null),
  ('Prof. Harish Ojha','BIOM',null,null), ('Prof. Komal Shinde','BIOM',null,null), ('Prof. Sampada Pawar','BIOM',null,null)
) as v(n, d, a, note);

-- ---------------------------------------------------------------------
-- Internship: department + selected faculty (the record id, not just a name)
-- ---------------------------------------------------------------------
alter table public.student_internships
  add column department_code text references public.departments (code) on update cascade,
  add column faculty_id      uuid references public.faculty (id) on delete restrict;
create index student_internships_faculty_idx on public.student_internships (faculty_id);

-- ---------------------------------------------------------------------
-- Access: students get a safe, read-only view; only admins read the table
-- ---------------------------------------------------------------------
alter table public.departments enable row level security;
alter table public.faculty     enable row level security;
revoke all on public.departments, public.faculty from public, anon, authenticated;
grant select on public.departments, public.faculty to authenticated;

create policy dept_select on public.departments for select to authenticated using (true);
create policy active_only on public.departments as restrictive for all to authenticated using (public.is_account_active());
create policy faculty_select_admin on public.faculty for select to authenticated using (public.is_admin());
create policy active_only on public.faculty as restrictive for all to authenticated using (public.is_account_active());

-- No e-mail / login linkage is exposed here.
create view public.faculty_options as
select f.id, f.full_name, f.department_code, f.designation, f.is_available, f.availability_note
  from public.faculty f
 where not f.is_archived and public.is_account_active();
revoke all on public.faculty_options from public, anon, authenticated;
grant select on public.faculty_options to authenticated;

grant insert (department_code, faculty_id) on public.student_internships to authenticated;
grant update (department_code, faculty_id) on public.student_internships to authenticated;

-- A pending request (no mentor yet) must be allowed to end without one (re-selection / reassignment).
alter table public.mentor_assignments drop constraint assignment_mentor_required;
alter table public.mentor_assignments add constraint assignment_mentor_required check (
  (status = 'pending' and mentor_id is null)
  or (status = 'active' and mentor_id is not null)
  or status = 'ended'
);

-- ---------------------------------------------------------------------
-- Assignment sync driven by the selected faculty record
-- ---------------------------------------------------------------------
create or replace function public.sync_assignment_faculty(p_student uuid, p_faculty uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  f        public.faculty%rowtype;
  v_mentor uuid;
  v_cur    public.mentor_assignments%rowtype;
  v_has    boolean;
  v_sname  text;
begin
  select * into f from public.faculty where id = p_faculty;
  if not found then return; end if;
  select id into v_mentor from public.profiles
   where id = f.profile_id and role = 'mentor' and approval_status = 'approved' and is_active;

  select * into v_cur from public.mentor_assignments
   where student_id = p_student and status in ('active', 'pending');
  v_has := found;

  if v_has and v_mentor is not null and v_cur.status = 'active' and v_cur.mentor_id = v_mentor then
    return;
  end if;
  if v_has and v_mentor is null and v_cur.status = 'pending' and v_cur.requested_mentor_name = f.full_name then
    return;
  end if;
  if v_has then
    update public.mentor_assignments set status = 'ended', ended_at = now() where id = v_cur.id;
  end if;

  select full_name into v_sname from public.profiles where id = p_student;

  if v_mentor is not null then
    insert into public.mentor_assignments
      (student_id, mentor_id, requested_mentor_email, requested_mentor_name, status, source)
    values (p_student, v_mentor, f.email, f.full_name, 'active', 'auto');
    perform public.notify_user(v_mentor, 'student_assigned', 'New student assigned',
      coalesce(v_sname, 'A student') || ' has been assigned to you.', '/mentor/students/' || p_student);
    perform public.notify_user(p_student, 'mentor_assigned', 'Mentor linked',
      f.full_name || ' is now your mentor.', '/student/internship');
  else
    insert into public.mentor_assignments
      (student_id, mentor_id, requested_mentor_email, requested_mentor_name, status, source)
    values (p_student, null, f.email, f.full_name, 'pending', 'auto');
    perform public.notify_admins('assignment_pending', 'Mentor account needs linking',
      coalesce(v_sname, 'A student') || ' selected ' || f.full_name || ' (' || f.department_code ||
      '), who has no linked mentor login yet.', '/admin/faculty');
  end if;
end $$;

create or replace function public.resync_faculty_students(p_faculty uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select student_id from public.student_internships where faculty_id = p_faculty loop
    perform public.sync_assignment_faculty(r.student_id, p_faculty);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Enforcement on the internship row (frontend filtering is not trusted)
-- ---------------------------------------------------------------------
create or replace function public.internships_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare f public.faculty%rowtype; v_student boolean; v_changed boolean;
begin
  new.company_name := btrim(new.company_name);
  new.domain       := btrim(new.domain);
  new.updated_at   := now();
  v_student := public.my_role() = 'student';

  if new.faculty_id is null then
    if v_student then
      raise exception 'Select your department and a mentor from the faculty list';
    end if;
    new.mentor_email := lower(btrim(new.mentor_email));
    new.mentor_name  := btrim(new.mentor_name);
    return new;                                   -- legacy / system rows keep their free-text mentor
  end if;

  v_changed := tg_op = 'INSERT' or old.faculty_id is distinct from new.faculty_id
               or old.department_code is distinct from new.department_code;
  if not v_changed then
    -- unrelated edit (company, dates, months…): the mentor can't be altered through the free-text columns
    if v_student then new.mentor_name := old.mentor_name; new.mentor_email := old.mentor_email; end if;
    return new;
  end if;

  select * into f from public.faculty where id = new.faculty_id;
  if not found or f.is_archived then raise exception 'Choose a mentor from the faculty list'; end if;

  if new.department_code is null then
    if v_student then raise exception 'Select your department first'; end if;
    new.department_code := f.department_code;
  end if;

  if not public.is_admin() then
    if f.department_code is distinct from new.department_code then
      raise exception 'That faculty member does not belong to the selected department';
    end if;
    if not f.is_available then
      raise exception '% is currently unavailable as a mentor', f.full_name;
    end if;
  end if;

  new.mentor_name  := f.full_name;
  new.mentor_email := coalesce(f.email, '');
  return new;
end $$;

create or replace function public.internships_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set internship_profile_completed = true where id = new.student_id;
    perform public.log_audit('internship.created', 'internship', new.id,
      jsonb_build_object('company', new.company_name, 'domain', new.domain,
                         'department', new.department_code, 'faculty_id', new.faculty_id));
  elsif (old.company_name, old.domain, old.mentor_name, old.mentor_email, old.start_date, old.end_date,
         old.department_code, old.faculty_id)
        is distinct from
        (new.company_name, new.domain, new.mentor_name, new.mentor_email, new.start_date, new.end_date,
         new.department_code, new.faculty_id) then
    perform public.log_audit('internship.updated', 'internship', new.id, jsonb_build_object(
      'before', to_jsonb(old) - 'created_at' - 'updated_at',
      'after',  to_jsonb(new) - 'created_at' - 'updated_at'));
  end if;

  -- keep the profile's branch in step with the chosen department
  if new.department_code is not null then
    update public.profiles set branch = new.department_code
     where id = new.student_id and branch is distinct from new.department_code;
  end if;

  if new.faculty_id is not null then
    if tg_op = 'INSERT' or old.faculty_id is distinct from new.faculty_id then
      perform public.sync_assignment_faculty(new.student_id, new.faculty_id);
    end if;
  elsif tg_op = 'INSERT' or old.mentor_email is distinct from new.mentor_email then
    perform public.sync_assignment(new.student_id, new.mentor_email, new.mentor_name);
  end if;
  return new;
end $$;

-- Linking a mentor login to a faculty record --------------------------------
create or replace function public.profiles_faculty_autolink()
returns trigger language plpgsql security definer set search_path = public as $$
declare f record;
begin
  if new.role = 'mentor' and new.approval_status = 'approved' and old.approval_status is distinct from 'approved' then
    for f in select id from public.faculty
              where email = new.email and profile_id is null and not is_archived loop
      update public.faculty set profile_id = new.id where id = f.id;
      perform public.resync_faculty_students(f.id);
    end loop;
  end if;
  return new;
end $$;
create trigger profiles_faculty_autolink_trg after update of approval_status on public.profiles
  for each row execute function public.profiles_faculty_autolink();

-- ---------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------
create or replace function public.admin_add_faculty(
  p_name text, p_department text, p_designation text default null, p_email text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid e-mail address'; end if;
  insert into public.faculty (full_name, department_code, designation, email)
  values (btrim(p_name), upper(btrim(p_department)), nullif(btrim(coalesce(p_designation, '')), ''), v_email)
  returning id into v_id;
  -- link straight away if a matching approved mentor account exists
  update public.faculty f set profile_id = p.id from public.profiles p
   where f.id = v_id and v_email is not null and p.email = v_email and p.role = 'mentor'
     and p.approval_status = 'approved' and not exists (select 1 from public.faculty x where x.profile_id = p.id);
  perform public.log_audit('faculty.added', 'faculty', v_id, jsonb_build_object('name', p_name, 'department', p_department));
  return v_id;
exception when unique_violation then
  raise exception 'A faculty member with that name or e-mail already exists in this department';
end $$;

create or replace function public.admin_update_faculty(
  p_id uuid, p_name text, p_department text, p_designation text default null, p_email text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_old public.faculty%rowtype; v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid e-mail address'; end if;
  select * into v_old from public.faculty where id = p_id;
  if not found then raise exception 'Faculty member not found'; end if;
  update public.faculty
     set full_name = btrim(p_name), department_code = upper(btrim(p_department)),
         designation = nullif(btrim(coalesce(p_designation, '')), ''), email = v_email
   where id = p_id;
  perform public.log_audit('faculty.updated', 'faculty', p_id, jsonb_build_object(
    'before', jsonb_build_object('name', v_old.full_name, 'department', v_old.department_code),
    'after',  jsonb_build_object('name', p_name, 'department', p_department)));
  -- students keep their record; the mentor name shown follows the faculty record
  update public.student_internships set mentor_name = btrim(p_name), mentor_email = coalesce(v_email, '')
   where faculty_id = p_id;
exception when unique_violation then
  raise exception 'A faculty member with that name or e-mail already exists in this department';
end $$;

create or replace function public.admin_set_faculty_availability(p_id uuid, p_available boolean, p_note text default null)
returns int language plpgsql security definer set search_path = public as $$
declare f public.faculty%rowtype; n int;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  update public.faculty set is_available = p_available,
         availability_note = case when p_available then null else nullif(btrim(coalesce(p_note, '')), '') end
   where id = p_id returning * into f;
  if not found then raise exception 'Faculty member not found'; end if;
  select count(*) into n from public.student_internships where faculty_id = p_id;
  perform public.log_audit(case when p_available then 'faculty.available' else 'faculty.unavailable' end,
    'faculty', p_id, jsonb_build_object('name', f.full_name, 'note', p_note));
  if not p_available and n > 0 then
    perform public.notify_admins('faculty_unavailable', 'Reassignment needed',
      f.full_name || ' is now unavailable and has ' || n || ' assigned student(s). Reassign them when ready.', '/admin/faculty');
  end if;
  return n;               -- students currently assigned (their records are preserved)
end $$;

create or replace function public.admin_remove_faculty(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare f public.faculty%rowtype; n int;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into f from public.faculty where id = p_id;
  if not found then raise exception 'Faculty member not found'; end if;
  select count(*) into n from public.student_internships where faculty_id = p_id;
  if n = 0 then
    delete from public.faculty where id = p_id;
    perform public.log_audit('faculty.deleted', 'faculty', p_id, jsonb_build_object('name', f.full_name));
    return 'deleted';
  end if;
  -- referenced by student records: archive instead, so history survives
  update public.faculty set is_archived = true, is_available = false, availability_note = 'Removed' where id = p_id;
  perform public.log_audit('faculty.archived', 'faculty', p_id, jsonb_build_object('name', f.full_name, 'students', n));
  perform public.notify_admins('faculty_unavailable', 'Reassignment needed',
    f.full_name || ' was removed and has ' || n || ' assigned student(s). Reassign them when ready.', '/admin/faculty');
  return 'archived';
end $$;

create or replace function public.admin_link_faculty(p_faculty uuid, p_profile uuid)
returns void language plpgsql security definer set search_path = public as $$
declare f public.faculty%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into f from public.faculty where id = p_faculty and not is_archived;
  if not found then raise exception 'Faculty member not found'; end if;
  if p_profile is not null then
    if not exists (select 1 from public.profiles where id = p_profile and role = 'mentor' and approval_status = 'approved') then
      raise exception 'Choose an approved mentor account';
    end if;
    update public.faculty set profile_id = null where profile_id = p_profile and id <> p_faculty;
  end if;
  update public.faculty set profile_id = p_profile where id = p_faculty;
  perform public.resync_faculty_students(p_faculty);
  perform public.log_audit('faculty.linked', 'faculty', p_faculty, jsonb_build_object('name', f.full_name, 'profile', p_profile));
end $$;

-- Admin: assign or reassign a student's mentor from the faculty directory (any department)
create or replace function public.admin_assign_faculty(p_student uuid, p_faculty uuid)
returns text language plpgsql security definer set search_path = public as $$
declare f public.faculty%rowtype; v_status text;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into f from public.faculty where id = p_faculty and not is_archived;
  if not found then raise exception 'Faculty member not found'; end if;
  if not f.is_available then raise exception '% is marked unavailable. Make them available first.', f.full_name; end if;
  if not exists (select 1 from public.student_internships where student_id = p_student) then
    raise exception 'This student has not registered an internship yet';
  end if;
  update public.student_internships set faculty_id = p_faculty where student_id = p_student;
  perform public.sync_assignment_faculty(p_student, p_faculty);   -- covers re-selecting the same faculty after a link change
  update public.mentor_assignments set source = 'admin', assigned_by = auth.uid()
   where student_id = p_student and status in ('active', 'pending');
  select status into v_status from public.mentor_assignments where student_id = p_student and status in ('active', 'pending');
  perform public.log_audit('assignment.set', 'profile', p_student, jsonb_build_object('faculty_id', p_faculty, 'faculty', f.full_name));
  return v_status;
end $$;

-- Existing admin_assign_mentor (mentor login) keeps working; if that login belongs to a faculty record, use it.
create or replace function public.admin_assign_mentor(p_student uuid, p_mentor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_student public.profiles%rowtype; v_mentor public.profiles%rowtype;
        v_email text; v_name text; v_fac uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into v_student from public.profiles where id = p_student and role = 'student';
  if not found then raise exception 'Student not found'; end if;
  select * into v_mentor from public.profiles
   where id = p_mentor and role = 'mentor' and approval_status = 'approved' and is_active;
  if not found then raise exception 'Choose an approved, active mentor account'; end if;

  select id into v_fac from public.faculty where profile_id = p_mentor and not is_archived;
  if v_fac is not null and exists (select 1 from public.student_internships where student_id = p_student) then
    perform public.admin_assign_faculty(p_student, v_fac);
    return;
  end if;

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

-- ---------------------------------------------------------------------
-- Function privileges (new functions default to PUBLIC execute — lock down)
-- ---------------------------------------------------------------------
revoke all on function
  public.sync_assignment_faculty(uuid, uuid), public.resync_faculty_students(uuid),
  public.internships_before(), public.internships_after(), public.profiles_faculty_autolink(),
  public.admin_add_faculty(text, text, text, text), public.admin_update_faculty(uuid, text, text, text, text),
  public.admin_set_faculty_availability(uuid, boolean, text), public.admin_remove_faculty(uuid),
  public.admin_link_faculty(uuid, uuid), public.admin_assign_faculty(uuid, uuid), public.admin_assign_mentor(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.admin_add_faculty(text, text, text, text), public.admin_update_faculty(uuid, text, text, text, text),
  public.admin_set_faculty_availability(uuid, boolean, text), public.admin_remove_faculty(uuid),
  public.admin_link_faculty(uuid, uuid), public.admin_assign_faculty(uuid, uuid), public.admin_assign_mentor(uuid, uuid)
  to authenticated;


-- ===== 0008_open_weeks.sql =====
-- =====================================================================
-- 0008 · Student-added months, everything unlocked, faculty-aware directory
-- Weekly slots are no longer date-gated: a student adds a month and its four
-- weeks are immediately open. Existing weekly updates are preserved.
-- =====================================================================

-- Months the student has added so far (4 weeks each)
alter table public.student_internships
  add column months_added int not null default 0 check (months_added between 0 and 24);
update public.student_internships i
   set months_added = least(24, coalesce((select max(month_no) from public.weekly_updates w where w.internship_id = i.id), 0));
alter table public.weekly_updates add constraint weekly_month_max check (month_no <= 24);

create or replace function public.add_internship_month()
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if public.my_role() is distinct from 'student' then raise exception 'Students only'; end if;
  update public.student_internships set months_added = months_added + 1
   where student_id = auth.uid() and months_added < 24
  returning months_added into v_n;
  if v_n is null then
    if exists (select 1 from public.student_internships where student_id = auth.uid()) then
      raise exception 'You have reached the maximum of 24 months';
    end if;
    raise exception 'Register your internship first';
  end if;
  return v_n;
end $$;

-- Only an empty last month can be taken back (nothing the student wrote is ever deleted).
create or replace function public.remove_internship_month()
returns int language plpgsql security definer set search_path = public as $$
declare v_i public.student_internships%rowtype;
begin
  if public.my_role() is distinct from 'student' then raise exception 'Students only'; end if;
  select * into v_i from public.student_internships where student_id = auth.uid() for update;
  if not found or v_i.months_added = 0 then raise exception 'There is no month to remove'; end if;
  if exists (select 1 from public.weekly_updates where internship_id = v_i.id and month_no = v_i.months_added) then
    raise exception 'Month % already has weekly updates, so it can''t be removed', v_i.months_added;
  end if;
  update public.student_internships set months_added = months_added - 1 where id = v_i.id;
  return v_i.months_added - 1;
end $$;

-- A weekly update in a later month implicitly adds that month
create or replace function public.weekly_bump_months()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.student_internships set months_added = greatest(months_added, new.month_no)
   where id = new.internship_id and months_added < new.month_no;
  return new;
end $$;
create trigger weekly_bump_months_trg after insert on public.weekly_updates
  for each row execute function public.weekly_bump_months();

-- No deadline locking: submissions are never flagged late.
create or replace function public.weekly_updates_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if (new.internship_id, new.student_id, new.month_no, new.week_no)
       is distinct from (old.internship_id, old.student_id, old.month_no, old.week_no) then
      raise exception 'A weekly update cannot be moved to another week';
    end if;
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
    new.revision_no  := case when tg_op = 'INSERT' then 1 else old.revision_no + 1 end;
    new.submitted_at := now();
    new.late         := false;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Gentle weekly nudge instead of deadline reminders (runs for the student or, via cron, everyone)
create or replace function public.generate_deadline_reminders(p_student uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select i.student_id, i.id as internship_id
      from public.student_internships i
      join public.profiles p on p.id = i.student_id and p.is_active
     where (p_student is null or i.student_id = p_student)
       and current_date between i.start_date and i.end_date
       and not exists (
             select 1 from public.weekly_updates w
              where w.internship_id = i.id and w.status <> 'draft' and w.submitted_at >= now() - interval '7 days')
  loop
    perform public.notify_user(r.student_id, 'deadline_reminder', 'Time for your weekly update',
      'You haven''t submitted a weekly update in the last 7 days.', '/student/weekly',
      'weekly:' || r.internship_id || ':' || to_char(date_trunc('week', current_date), 'YYYY-MM-DD'));
    n := n + 1;
  end loop;
  return n;
end $$;

-- Directory view: months-based totals, no overdue concept, faculty columns appended
create or replace view public.student_directory with (security_invoker = true) as
select
  p.id                           as student_id,
  p.email,
  p.full_name,
  p.branch,
  p.roll_number,
  p.is_active,
  p.internship_profile_completed,
  p.created_at                   as registered_at,
  i.id                           as internship_id,
  i.company_name,
  i.domain,
  i.start_date,
  i.end_date,
  i.mentor_name                  as requested_mentor_name,
  i.mentor_email                 as requested_mentor_email,
  public.academic_year(i.start_date) as academic_year,
  case when i.id is null then null
       when current_date < i.start_date then 'upcoming'
       when current_date > i.end_date   then 'completed'
       else 'active' end         as internship_status,
  (coalesce(i.months_added, 0) * 4)::int as weeks_total,
  a.status                       as assignment_status,
  a.mentor_id,
  m.full_name                    as mentor_name,
  m.email                        as mentor_email,
  coalesce(w.submitted, 0)       as weeks_submitted,
  coalesce(w.reviewed, 0)        as weeks_reviewed,
  coalesce(w.pending, 0)         as pending_reviews,
  coalesce(w.revision, 0)        as needs_revision,
  0::int                         as overdue,
  i.department_code,
  i.faculty_id,
  f.full_name                    as faculty_name,
  f.is_available                 as faculty_available,
  f.is_archived                  as faculty_archived
from public.profiles p
left join public.student_internships i on i.student_id = p.id
left join public.mentor_assignments a  on a.student_id = p.id and a.status in ('active', 'pending')
left join public.profiles m            on m.id = a.mentor_id
left join public.faculty f             on f.id = i.faculty_id
left join lateral (
  select count(*) filter (where u.status <> 'draft')               as submitted,
         count(*) filter (where u.status = 'reviewed')              as reviewed,
         count(*) filter (where u.status = 'pending_review')        as pending,
         count(*) filter (where u.status = 'needs_revision')        as revision
    from public.weekly_updates u
   where u.internship_id = i.id
) w on true
where p.role = 'student';

revoke all on function public.add_internship_month(), public.remove_internship_month(), public.weekly_bump_months(),
  public.weekly_updates_before(), public.generate_deadline_reminders(uuid) from public, anon, authenticated;
grant execute on function public.add_internship_month(), public.remove_internship_month() to authenticated;


-- ===== 0009_optional_weeks.sql =====
-- 0009: two optional extra weeks per month (weeks 5 and 6), same as the four regular ones.
-- Progress totals still count the four regular weeks per month; optional submissions are
-- stored, reviewed and certified exactly like any other week but never count against the student.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.weekly_updates'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%week_no%' and conname <> 'weekly_month_max'
  loop
    execute format('alter table public.weekly_updates drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.weekly_updates add constraint weekly_week_range check (week_no between 1 and 6);

-- Directory: progress counts regular weeks (1–4) only; optional weeks are reported separately.
create or replace view public.student_directory with (security_invoker = true) as
select
  p.id as student_id, p.email, p.full_name, p.branch, p.roll_number, p.is_active, p.internship_profile_completed,
  p.created_at as registered_at,
  i.id as internship_id, i.company_name, i.domain, i.start_date, i.end_date,
  i.mentor_name as requested_mentor_name, i.mentor_email as requested_mentor_email,
  public.academic_year(i.start_date) as academic_year,
  case when i.id is null then null
       when current_date < i.start_date then 'upcoming'
       when current_date > i.end_date   then 'completed'
       else 'active' end as internship_status,
  (coalesce(i.months_added, 0) * 4)::int as weeks_total,
  a.status as assignment_status, a.mentor_id, m.full_name as mentor_name, m.email as mentor_email,
  coalesce(w.submitted, 0) as weeks_submitted,
  coalesce(w.reviewed, 0)  as weeks_reviewed,
  coalesce(w.pending, 0)   as pending_reviews,
  coalesce(w.revision, 0)  as needs_revision,
  0::int as overdue,
  i.department_code, i.faculty_id,
  f.full_name as faculty_name, f.is_available as faculty_available, f.is_archived as faculty_archived
from public.profiles p
left join public.student_internships i on i.student_id = p.id
left join public.mentor_assignments a  on a.student_id = p.id and a.status in ('active', 'pending')
left join public.profiles m            on m.id = a.mentor_id
left join public.faculty f             on f.id = i.faculty_id
left join lateral (
  select count(*) filter (where u.status <> 'draft' and u.week_no <= 4) as submitted,
         count(*) filter (where u.status = 'reviewed')                  as reviewed,
         count(*) filter (where u.status = 'pending_review')            as pending,
         count(*) filter (where u.status = 'needs_revision')            as revision
    from public.weekly_updates u
   where u.internship_id = i.id
) w on true
where p.role = 'student';


-- ===== 0010_self_service_mentors.sql =====
-- 0010: no administrator involvement in mentoring.
--  * mentors are approved automatically when they register (verified college e-mail is the gate)
--  * a mentor picks "who they are" from the faculty list once; students who chose that faculty member
--    then appear on the mentor's dashboard automatically
--  * waiting assignments no longer notify admins

-- 1. New mentors are approved immediately --------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_email          text := lower(btrim(new.email));
  v_domain         text := split_part(lower(btrim(new.email)), '@', 2);
  v_meta_role      text := lower(coalesce(new.raw_user_meta_data ->> 'role', 'student'));
  v_role           public.user_role;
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
    'approved');
  return new;
end $$;

-- everyone who was waiting for approval is approved now
update public.profiles set approval_status = 'approved' where role = 'mentor' and approval_status = 'pending';

-- 2. A waiting assignment no longer notifies admins ------------------------------------------------
create or replace function public.sync_assignment_faculty(p_student uuid, p_faculty uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  f        public.faculty%rowtype;
  v_mentor uuid;
  v_cur    public.mentor_assignments%rowtype;
  v_has    boolean;
  v_sname  text;
begin
  select * into f from public.faculty where id = p_faculty;
  if not found then return; end if;
  select id into v_mentor from public.profiles
   where id = f.profile_id and role = 'mentor' and approval_status = 'approved' and is_active;

  select * into v_cur from public.mentor_assignments
   where student_id = p_student and status in ('active', 'pending');
  v_has := found;

  if v_has and v_mentor is not null and v_cur.status = 'active' and v_cur.mentor_id = v_mentor then
    return;
  end if;
  if v_has and v_mentor is null and v_cur.status = 'pending' and v_cur.requested_mentor_name = f.full_name then
    return;
  end if;
  if v_has then
    update public.mentor_assignments set status = 'ended', ended_at = now() where id = v_cur.id;
  end if;

  select full_name into v_sname from public.profiles where id = p_student;

  if v_mentor is not null then
    insert into public.mentor_assignments
      (student_id, mentor_id, requested_mentor_email, requested_mentor_name, status, source)
    values (p_student, v_mentor, f.email, f.full_name, 'active', 'auto');
    perform public.notify_user(v_mentor, 'student_assigned', 'New student assigned',
      coalesce(v_sname, 'A student') || ' has been assigned to you.', '/mentor/students/' || p_student);
    perform public.notify_user(p_student, 'mentor_assigned', 'Mentor linked',
      f.full_name || ' is now your mentor.', '/student/internship');
  else
    -- the faculty member hasn't signed up yet: the student waits and is attached automatically once they do
    insert into public.mentor_assignments
      (student_id, mentor_id, requested_mentor_email, requested_mentor_name, status, source)
    values (p_student, null, f.email, f.full_name, 'pending', 'auto');
  end if;
end $$;

-- 3. Mentor self-service: automatic link by e-mail, or pick yourself from the list -----------------
create or replace function public.profiles_faculty_autolink_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare f record;
begin
  if new.role = 'mentor' then
    for f in select id from public.faculty
              where lower(email) = lower(new.email) and profile_id is null and not is_archived loop
      update public.faculty set profile_id = new.id where id = f.id;
      perform public.resync_faculty_students(f.id);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists profiles_faculty_autolink_ins_trg on public.profiles;
create trigger profiles_faculty_autolink_ins_trg after insert on public.profiles
  for each row execute function public.profiles_faculty_autolink_insert();

create or replace function public.my_faculty_record()
returns table (id uuid, full_name text, department_code text, designation text)
language sql stable security definer set search_path = public as $$
  select f.id, f.full_name, f.department_code, f.designation
    from public.faculty f
   where f.profile_id = auth.uid() and not f.is_archived and public.my_role() = 'mentor'
$$;

create or replace function public.claimable_faculty()
returns table (id uuid, full_name text, department_code text, designation text)
language sql stable security definer set search_path = public as $$
  select f.id, f.full_name, f.department_code, f.designation
    from public.faculty f
   where public.my_role() = 'mentor' and not f.is_archived and f.profile_id is null
     and (f.email is null or lower(f.email) = lower((select p.email from public.profiles p where p.id = auth.uid())))
   order by f.department_code, f.full_name
$$;

create or replace function public.claim_my_faculty(p_faculty uuid)
returns void language plpgsql security definer set search_path = public as $$
declare f public.faculty%rowtype; me public.profiles%rowtype; v_old uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or me.role <> 'mentor' or not me.is_active then raise exception 'Only mentors can do this'; end if;
  select * into f from public.faculty where id = p_faculty for update;
  if not found or f.is_archived then raise exception 'Choose your name from the faculty list'; end if;
  if f.profile_id is not null and f.profile_id <> me.id then
    raise exception '% is already linked to another account', f.full_name;
  end if;
  if f.email is not null and lower(f.email) <> lower(me.email) then
    raise exception 'This faculty record is reserved for a different e-mail address';
  end if;
  -- switching profile: release the previous record (its students wait for their mentor again)
  for v_old in select id from public.faculty where profile_id = me.id and id <> p_faculty loop
    update public.faculty set profile_id = null where id = v_old;
    perform public.resync_faculty_students(v_old);
  end loop;
  update public.faculty set profile_id = me.id where id = p_faculty;
  update public.profiles set department = f.department_code where id = me.id;
  perform public.resync_faculty_students(p_faculty);
  perform public.log_audit('faculty.claimed', 'faculty', p_faculty, jsonb_build_object('mentor', me.id));
end $$;

revoke all on function public.profiles_faculty_autolink_insert(), public.my_faculty_record(),
  public.claimable_faculty(), public.claim_my_faculty(uuid) from public, anon, authenticated;
grant execute on function public.my_faculty_record(), public.claimable_faculty(), public.claim_my_faculty(uuid) to authenticated;


-- ===== 0011_offer_letter.sql =====
-- 0011: offer letter on the internship.
--  * a new file kind 'offer_letter' that hangs off the internship (one per internship)
--  * visibility reuses the existing rules: the owner, admins and the student's mentor can read it
-- Additive: existing files are untouched.

do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.uploaded_files'::regclass and contype = 'c'
              and (pg_get_constraintdef(oid) like '%internship_doc%')
  loop
    execute format('alter table public.uploaded_files drop constraint %I', c);
  end loop;
end $$;

alter table public.uploaded_files
  add constraint uploaded_files_kind_check
    check (kind in ('supporting', 'certificate', 'achievement', 'internship_doc', 'offer_letter')),
  add constraint file_kind_matches_parent check (
    (weekly_update_id is not null and kind in ('supporting', 'certificate')) or
    (achievement_id   is not null and kind = 'achievement') or
    (internship_id    is not null and kind in ('internship_doc', 'offer_letter'))
  );

-- one offer letter per internship (replace = remove, then upload)
create unique index if not exists uploaded_files_one_offer_letter
  on public.uploaded_files (internship_id) where kind = 'offer_letter';
