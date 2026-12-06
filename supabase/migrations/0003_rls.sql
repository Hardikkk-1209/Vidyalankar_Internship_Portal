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
