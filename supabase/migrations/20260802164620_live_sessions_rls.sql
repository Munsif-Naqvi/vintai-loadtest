-- Migration: enable and force RLS on public.live_sessions, define baseline policies
-- Kept modular (one concern per policy) so admin-override policies can be
-- added later without editing these.

alter table public.live_sessions enable row level security;
alter table public.live_sessions force row level security;

-- SELECT: anyone can view sessions that are Scheduled or Live
create policy "live_sessions_select_public"
  on public.live_sessions
  for select
  to public
  using (status in ('Scheduled', 'Live'));

-- SELECT: a supplier can view all of their own sessions, regardless of status
create policy "live_sessions_select_own"
  on public.live_sessions
  for select
  to authenticated
  using (supplier_id = auth.uid());

-- INSERT: a supplier may only create sessions attributed to themselves
create policy "live_sessions_insert_own"
  on public.live_sessions
  for insert
  to authenticated
  with check (supplier_id = auth.uid());

-- UPDATE: a supplier may only update their own sessions
create policy "live_sessions_update_own"
  on public.live_sessions
  for update
  to authenticated
  using (supplier_id = auth.uid())
  with check (supplier_id = auth.uid());

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete rows through the API.

-- Admin override policies (e.g. full SELECT/UPDATE/DELETE for admins)
-- are intentionally deferred to a future migration.