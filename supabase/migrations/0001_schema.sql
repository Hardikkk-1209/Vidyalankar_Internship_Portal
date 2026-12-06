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
