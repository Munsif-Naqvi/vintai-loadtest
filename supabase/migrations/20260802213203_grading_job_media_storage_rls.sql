-- Migration: RLS policies on storage.objects for the grading-job-media bucket
-- Assumes the bucket already exists and RLS is already enabled on
-- storage.objects (enabled by default in Supabase). This bucket is private:
-- there is no public SELECT policy.
-- Object paths follow the format <grading_job_id>/<uuid>.<extension>;
-- ownership is derived by extracting the first path segment via
-- storage.foldername() and checking it transitively through
-- grading_jobs -> presentations -> live_sessions -> supplier_id.
-- INSERT/UPDATE/DELETE are intentionally omitted: objects are uploaded (and
-- never modified or removed) by the backend using the service role, which
-- bypasses RLS entirely.

-- SELECT: a supplier can read objects for grading jobs that ultimately
-- belong to one of their own live sessions
create policy "grading_job_media_objects_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'grading-job-media'
    and exists (
      select 1
      from public.grading_jobs
      join public.presentations
        on presentations.id = grading_jobs.presentation_id
      join public.live_sessions
        on live_sessions.id = presentations.live_session_id
      where grading_jobs.id = (storage.foldername(name))[1]::uuid
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- INSERT: intentionally no policy — objects are uploaded only by the
-- backend via the service role, never by clients.

-- UPDATE: intentionally no policy — objects are not modified by clients.

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete objects through the API.

-- Admin override policies are intentionally deferred to a future migration.