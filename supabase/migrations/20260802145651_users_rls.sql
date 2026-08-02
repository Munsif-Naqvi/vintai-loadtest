-- Migration: enable RLS on public.users and define baseline policies
-- Matrix: public SELECT, self-only UPDATE, no client INSERT, no DELETE

alter table public.users enable row level security;

-- SELECT: anyone (including anonymous requests) can read all rows
create policy "users_select_public"
  on public.users
  for select
  to public
  using (true);

-- UPDATE: an authenticated user may update only their own row
create policy "users_update_own"
  on public.users
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- INSERT: intentionally no policy — rows are created server-side
-- (e.g. via a trigger on auth.users or a service-role call), never
-- directly by clients.

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete rows through the API.