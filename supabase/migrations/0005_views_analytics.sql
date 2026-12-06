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
