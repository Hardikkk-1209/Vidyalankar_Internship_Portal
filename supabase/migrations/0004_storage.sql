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
