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
