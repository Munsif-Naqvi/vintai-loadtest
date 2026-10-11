-- Migration: grading-job cancellation lifecycle
--
-- 1. At most one active (Pending/Processing) grading job per presentation,
--    enforced by the database rather than only by the application's
--    best-effort pre-check in startLiveGradingJob().
-- 2. create_grading_job() refuses to create a second active job for the
--    same presentation, with a clear error, instead of relying on the
--    caller's check.
-- 3. cancel_grading_job(): narrow SECURITY DEFINER RPC that moves the
--    caller's own Pending/Processing job to Cancelled. grading_jobs still
--    has no client UPDATE policy — same pattern as create_grading_job()
--    and create_grading_job_media().
--
-- Cancelled jobs are kept (history is preserved) and are not active, so
-- they never block a new attempt; a new attempt is always a new row.

-- ---------------------------------------------------------------------
-- 1. One active job per presentation
-- ---------------------------------------------------------------------

-- The unique index below can't be created if some presentation already
-- has more than one active job (possible before this migration, since
-- the only guard was a non-atomic pre-check). Keep the newest active job
-- for each such presentation and cancel the older duplicates, rather
-- than deleting anything.
update public.grading_jobs gj
set status = 'Cancelled'
where gj.status in ('Pending', 'Processing')
  and exists (
    select 1
    from public.grading_jobs newer
    where newer.presentation_id = gj.presentation_id
      and newer.status in ('Pending', 'Processing')
      and (newer.created_at, newer.id) > (gj.created_at, gj.id)
  );

create unique index grading_jobs_one_active_per_presentation
  on public.grading_jobs (presentation_id)
  where status in ('Pending', 'Processing');

-- ---------------------------------------------------------------------
-- 2. create_grading_job(): authoritative duplicate-active-job check
-- ---------------------------------------------------------------------
-- Body identical to the current definition
-- (20260824041625_max_live_session_duration.sql) apart from the active-
-- job check and the unique_violation handler around the insert.

create or replace function public.create_grading_job(
  p_live_session_id uuid
)
returns table (grading_job_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_status public.live_session_status;
  v_started_at timestamptz;
  v_active_presentation_id uuid;
  v_new_grading_job_id uuid;
begin
  select status, started_at into v_session_status, v_started_at
  from public.live_sessions
  where id = p_live_session_id
    and supplier_id = auth.uid();

  if not found then
    raise exception 'Live session not found or not accessible.';
  end if;

  if v_session_status <> 'Live' then
    raise exception 'This live session is not currently live.';
  end if;

  if v_started_at is not null and v_started_at + interval '60 minutes' <= now() then
    raise exception 'This live session has reached its maximum duration.';
  end if;

  select id into v_active_presentation_id
  from public.presentations
  where live_session_id = p_live_session_id
    and ended_at is null;

  if not found then
    raise exception 'No listing is currently being presented.';
  end if;

  -- Cancelled, Completed and Failed jobs don't count — only an in-flight
  -- job blocks a new attempt.
  if exists (
    select 1
    from public.grading_jobs
    where presentation_id = v_active_presentation_id
      and status in ('Pending', 'Processing')
  ) then
    raise exception 'A grading inspection is already in progress for this item.';
  end if;

  -- grading_jobs_one_active_per_presentation is the hard backstop for two
  -- concurrent calls that both passed the check above.
  begin
    insert into public.grading_jobs (presentation_id, status)
    values (v_active_presentation_id, 'Pending')
    returning id into v_new_grading_job_id;
  exception
    when unique_violation then
      raise exception 'A grading inspection is already in progress for this item.';
  end;

  return query select v_new_grading_job_id;
end;
$$;

revoke all on function public.create_grading_job(uuid) from public;
grant execute on function public.create_grading_job(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. cancel_grading_job()
-- ---------------------------------------------------------------------
-- Ownership is checked explicitly (grading_job -> presentation ->
-- live_session -> supplier_id = auth.uid()), the same way as
-- create_grading_job_media(). The status change is a single conditional
-- UPDATE: it only applies while the job is still Pending or Processing.
-- processGradingJob() likewise only moves a job out of Pending/Processing
-- with conditional updates (`.eq('status', ...)`), so whichever change
-- commits first wins and the other affects no rows — a late AI result
-- can't overwrite Cancelled, and a cancel can't overwrite a result that
-- already landed.

create or replace function public.cancel_grading_job(
  p_grading_job_id uuid
)
returns table (grading_job_id uuid, status public.grading_job_status)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.grading_job_status;
begin
  select gj.status into v_current_status
  from public.grading_jobs gj
  join public.presentations p on p.id = gj.presentation_id
  join public.live_sessions ls on ls.id = p.live_session_id
  where gj.id = p_grading_job_id
    and ls.supplier_id = auth.uid();

  if not found then
    raise exception 'Grading job not found or not accessible.';
  end if;

  update public.grading_jobs gj
  set status = 'Cancelled'
  where gj.id = p_grading_job_id
    and gj.status in ('Pending', 'Processing');

  if not found then
    raise exception 'This grading job has already finished and can no longer be cancelled.';
  end if;

  return query select p_grading_job_id, 'Cancelled'::public.grading_job_status;
end;
$$;

revoke all on function public.cancel_grading_job(uuid) from public;
grant execute on function public.cancel_grading_job(uuid) to authenticated;
