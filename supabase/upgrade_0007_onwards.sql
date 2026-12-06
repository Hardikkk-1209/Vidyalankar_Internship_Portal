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
