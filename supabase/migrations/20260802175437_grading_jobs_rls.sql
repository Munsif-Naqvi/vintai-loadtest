-- Migration: enable and force RLS on public.grading_jobs, define baseline policy
-- Ownership is derived transitively through presentations -> live_sessions,
-- checked via a chained EXISTS subquery.
-- INSERT/UPDATE are intentionally omitted: grading jobs are created and
-- progressed exclusively by the backend using the service role, which
-- bypasses RLS entirely.

alter table public.grading_jobs enable row level security;
alter table public.grading_jobs force row level security;

-- SELECT: a supplier can view grading jobs for presentations that belong
-- to one of their own live sessions
create policy "grading_jobs_select_own"
  on public.grading_jobs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.presentations
      join public.live_sessions
        on live_sessions.id = presentations.live_session_id
      where presentations.id = grading_jobs.presentation_id
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- INSERT: intentionally no policy — grading jobs are created only by the
-- backend via the service role, never by clients.

-- UPDATE: intentionally no policy — workflow progression (Pending ->
-- Processing -> Completed/Failed) is handled by the backend via the
-- service role, never by clients.

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete rows through the API.

-- Admin override policies (e.g. full SELECT for admins) are intentionally
-- deferred to a future migration.