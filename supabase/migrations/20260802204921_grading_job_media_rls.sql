-- Migration: enable and force RLS on public.grading_job_media, define baseline policy
-- Ownership is derived transitively through grading_jobs -> presentations ->
-- live_sessions, checked via a chained EXISTS subquery.
-- INSERT/UPDATE/DELETE are intentionally omitted: media records are created
-- (and never modified or removed) by the backend using the service role,
-- which bypasses RLS entirely.

alter table public.grading_job_media enable row level security;
alter table public.grading_job_media force row level security;

-- SELECT: a supplier can view media for grading jobs that ultimately
-- belong to one of their own live sessions
create policy "grading_job_media_select_own"
  on public.grading_job_media
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.grading_jobs
      join public.presentations
        on presentations.id = grading_jobs.presentation_id
      join public.live_sessions
        on live_sessions.id = presentations.live_session_id
      where grading_jobs.id = grading_job_media.grading_job_id
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- INSERT: intentionally no policy — media records are created only by the
-- backend via the service role, never by clients.

-- UPDATE: intentionally no policy — media records are not modified by
-- clients.

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete rows through the API.

-- Admin override policies (e.g. full SELECT for admins) are intentionally
-- deferred to a future migration.