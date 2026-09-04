-- Migration: create the avatars Storage bucket and its RLS policies
-- Unlike listing-media (whose own migration assumes the bucket already
-- exists), no 'avatars' bucket exists anywhere in this project yet, so
-- this migration creates it directly rather than assuming it's already
-- set up elsewhere — without it, avatar uploads have nowhere to go.
--
-- Object paths follow the format <user_id>/avatar (no extension — the
-- served content type comes from the object's stored Content-Type, set
-- explicitly at upload time, not from the object key). Ownership is
-- derived by extracting the first path segment via storage.foldername()
-- and checking it against auth.uid() directly — there's no separate
-- owning row the way listing_media has one per listing, since avatar_url
-- lives directly on public.users.
--
-- Public, and public SELECT: an avatar is meant to be visible wherever a
-- user's profile is shown (e.g. UserMenu), matching public.users'
-- own existing "users_select_public" policy — a private bucket would
-- make avatar_url unusable without a signed-URL layer this project has
-- no other precedent for.

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- SELECT: anyone, including anonymous users, can read objects in the
-- avatars bucket
create policy "avatars_objects_select_public"
  on storage.objects
  for select
  to public
  using (bucket_id = 'avatars');

-- INSERT: a user may only upload an object into their own folder
create policy "avatars_objects_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- UPDATE: a user may only update an object in their own folder
create policy "avatars_objects_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- DELETE: a user may only delete an object in their own folder
create policy "avatars_objects_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
