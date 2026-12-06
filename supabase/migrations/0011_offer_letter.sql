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
