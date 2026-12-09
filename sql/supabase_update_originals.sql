-- =====================================================================
-- UPDATE: lets the website also keep the customer's ORIGINAL pictures (full quality).
-- Run this ONCE in Supabase > SQL Editor > New query > paste > Run.
-- It is safe to run more than once. Nothing else is changed.
-- =====================================================================

-- the "designs" bucket also accepts the original picture types, up to 25 MB each
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('designs', 'designs', true, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- customers may upload new files only, to this exact path shape (now also "-original-")
drop policy if exists "designs: anyone can upload" on storage.objects;
create policy "designs: anyone can upload"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'designs'
    and name ~ '^orders/ORD-[A-Z0-9]{6,40}/[a-f0-9]{32}-(print|preview|original)-[0-9]{1,3}\.(jpg|png|webp|gif|heic|heif)$'
  );
