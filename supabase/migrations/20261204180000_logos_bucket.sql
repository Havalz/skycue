-- SKYCUE L1 "Logos": a private Storage bucket of client logo SVGs.
--
-- Run once in the Snap Cloud dashboard SQL editor (project "skycue"), or with
-- `supabase db push`. Documented in docs/prototype/LOGOS_SETUP.md.
--
-- Who can do what:
--   - A designer uploads logos in the dashboard (Storage > logos > Upload).
--     Dashboard uploads use the service role and bypass RLS.
--   - The Lens signs in with Snapchat (role "authenticated") and may only list
--     and download objects in this bucket: one SELECT policy below.
--   - Nobody can write from the Lens: there is no INSERT, UPDATE or DELETE
--     policy for this bucket, and RLS on storage.objects denies whatever no
--     policy allows. Anonymous sign-in stays off, so "anon" reads nothing.
--
-- Grants: storage.objects is owned by Supabase (supabase_storage_admin), and
-- its grants to "authenticated" are part of the platform; this migration does
-- not change them. Access is decided by RLS, which is always on for that
-- table. The verification queries at the end show both.

-- 1. The bucket: private, SVG only, at most 64 KB per file (the Lens checks 64 KB again).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', false, 65536, array['image/svg+xml'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Signed-in users may list and read logos. Nothing else.
drop policy if exists "logos: signed-in users can list and read" on storage.objects;
create policy "logos: signed-in users can list and read"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'logos');

-- 3. Verification (read only). Expected:
--    a) one row: logos | false | 65536 | {image/svg+xml}
--    b) relrowsecurity = true
--    c) for bucket "logos", exactly one policy, cmd SELECT, roles {authenticated}
--
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'logos';
-- select relrowsecurity from pg_class where oid = 'storage.objects'::regclass;
-- select policyname, cmd, roles, qual from pg_policies
--   where schemaname = 'storage' and tablename = 'objects' and qual like '%logos%';
