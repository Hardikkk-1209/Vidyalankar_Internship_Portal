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
