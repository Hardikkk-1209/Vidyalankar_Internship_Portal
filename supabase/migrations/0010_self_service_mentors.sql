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
