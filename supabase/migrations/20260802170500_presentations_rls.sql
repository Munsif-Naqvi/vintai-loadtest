-- Migration: enable and force RLS on public.presentations, define baseline policies
-- Ownership is derived from the parent live_session (presentations have no
-- supplier_id of their own), checked via EXISTS subqueries.
-- Kept modular (one concern per policy) so admin-override policies can be
-- added later without editing these.

alter table public.presentations enable row level security;
alter table public.presentations force row level security;

-- SELECT: anyone can view presentations belonging to a Scheduled or Live session
create policy "presentations_select_public"
  on public.presentations
  for select
  to public
  using (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.status in ('Scheduled', 'Live')
    )
  );

-- SELECT: a supplier can view all presentations belonging to their own sessions,
-- regardless of session status
create policy "presentations_select_own"
  on public.presentations
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- INSERT: a supplier may only create presentations under their own session
create policy "presentations_insert_own"
  on public.presentations
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- UPDATE: a supplier may only update presentations belonging to their own session
-- (session status is intentionally not checked here; "only while active" is
-- application business logic, not an RLS concern)
create policy "presentations_update_own"
  on public.presentations
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete rows through the API.

-- Admin override policies (e.g. full SELECT/UPDATE/DELETE for admins)
-- are intentionally deferred to a future migration.