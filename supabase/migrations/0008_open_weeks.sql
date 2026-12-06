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
