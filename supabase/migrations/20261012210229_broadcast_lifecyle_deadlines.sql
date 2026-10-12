-- Migration: broadcast-confirmed live-session deadlines
--
-- Refines the existing Live lifecycle (see 20260824041625_max_live_session_duration.sql)
-- without adding a session status, a second timer, or new infrastructure.
-- Session status stays Scheduled / Live / Ended / Expired. What changes is
-- WHEN a Live session is automatically expired, and what the 60 minutes
-- are measured from.
--
-- === Authoritative broadcast signal ===
--
-- Nothing on the server knew whether video was actually flowing — "Live"
-- only meant "activated". Two nullable columns now record it:
--
--   broadcast_started_at   first confirmed broadcast; set once, never reset
--                          (so reconnecting can't extend the 60 minutes)
--   broadcast_last_seen_at most recent heartbeat from the supplier's
--                          broadcaster while its WebRTC connection to
--                          Cloudflare is connected (every 5 seconds)
--
-- Both are written only by record_broadcast_heartbeat() below.
--
-- === Deadlines (all enforced by expire_overdue_live_sessions()) ===
--
--   startup   activated (started_at) but never broadcast within 90 s
--   duration  broadcast_started_at + 60 minutes
--   recovery  no heartbeat for 95 s once broadcasting has started —
--             i.e. a 90-second recovery window counted from the first
--             missed 5-second heartbeat
--
-- All three end the session as 'Expired' — the existing meaning of that
-- status ("the system closed it automatically", as opposed to the
-- supplier's own 'Ended'). The reason is derivable from the timestamps,
-- so no reason column is added.
--
-- The existing 30-second pg_cron job ('expire-overdue-live-sessions')
-- keeps calling this same function, so every deadline is enforced even
-- when the supplier's browser is closed; the supplier's browser also
-- calls it at each deadline (expireLiveSessionIfDue) for a prompt end
-- plus the realtime/Cloudflare cascade only TypeScript can perform.
--
-- === Concurrency ===
--
-- The sweep and the heartbeat are both single conditional UPDATEs on the
-- same row, each re-checking status = 'Live' and the deadlines against
-- the database clock. Postgres serializes them on the row lock and
-- re-evaluates the losing statement's WHERE clause, so a late heartbeat
-- can never revive an Expired/Ended session, and a heartbeat that lands
-- first correctly prevents the sweep from expiring a recovered session.

alter table public.live_sessions
  add column broadcast_started_at timestamptz,
  add column broadcast_last_seen_at timestamptz;

comment on column public.live_sessions.broadcast_started_at is
  'First server-recorded broadcast heartbeat. Start of the 60-minute broadcast limit; never reset by reconnection.';
comment on column public.live_sessions.broadcast_last_seen_at is
  'Most recent broadcast heartbeat. Drives the 90-second reconnection window.';

-- Sessions already Live when this migration runs keep their original
-- 60-minute deadline (measured from started_at, as before). They get a
-- recovery window starting now; their broadcaster must be running this
-- release's client to keep heartbeating — see the final report.
update public.live_sessions
set broadcast_started_at = started_at,
    broadcast_last_seen_at = now()
where status = 'Live'
  and started_at is not null;

-- ---------------------------------------------------------------------
-- 1. Heartbeat: the only writer of the broadcast_* columns
-- ---------------------------------------------------------------------
-- SECURITY INVOKER, explicit supplier_id = auth.uid(): the same pattern as
-- end_live_session(); live_sessions_update_own (verified suppliers only)
-- still applies. Refuses — returns no row — once the session isn't Live
-- or any deadline has passed, so a late reconnect gets a clear "no" and
-- can't resurrect anything.
create or replace function public.record_broadcast_heartbeat(
  p_live_session_id uuid
)
returns table (
  broadcast_started_at timestamptz,
  broadcast_last_seen_at timestamptz,
  server_now timestamptz
)
language plpgsql
security invoker
set search_path = public
as $$
begin
  return query
  update public.live_sessions ls
  set broadcast_started_at = coalesce(ls.broadcast_started_at, now()),
      broadcast_last_seen_at = now(),
      updated_at = now()
  where ls.id = p_live_session_id
    and ls.supplier_id = auth.uid()
    and ls.status = 'Live'
    and ls.started_at is not null
    and (
      (ls.broadcast_started_at is null
        and ls.started_at + interval '90 seconds' > now())
      or (ls.broadcast_started_at is not null
        and ls.broadcast_started_at + interval '60 minutes' > now()
        and ls.broadcast_last_seen_at + interval '95 seconds' > now())
    )
  returning ls.broadcast_started_at, ls.broadcast_last_seen_at, now();
end;
$$;

revoke all on function public.record_broadcast_heartbeat(uuid) from public;
grant execute on function public.record_broadcast_heartbeat(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. expire_overdue_live_sessions(): startup, duration and recovery
-- ---------------------------------------------------------------------
-- Same signature, grants and caller contract as before (pg_cron sweep +
-- expireLiveSessionIfDue). The WHERE clause changes, and the presentations
-- update is fixed (see below). Still only ever
-- acts on a session that is genuinely past a deadline, which is why it
-- remains callable by any authenticated user (see the original comment).
create or replace function public.expire_overdue_live_sessions(
  p_live_session_id uuid default null
)
returns table (live_session_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expired_ids uuid[];
begin
  with expired as (
    update public.live_sessions
    set status = 'Expired', ended_at = now(), updated_at = now()
    where status = 'Live'
      and started_at is not null
      and (
        -- startup window: activated, never broadcast
        (broadcast_started_at is null
          and started_at + interval '90 seconds' <= now())
        -- 60-minute broadcast limit
        or (broadcast_started_at is not null
          and broadcast_started_at + interval '60 minutes' <= now())
        -- recovery window: broadcasting stopped heartbeating
        or (broadcast_started_at is not null
          and broadcast_last_seen_at + interval '95 seconds' <= now())
      )
      and (p_live_session_id is null or id = p_live_session_id)
    returning id
  )
  select array_agg(id) into v_expired_ids from expired;

  -- presentations.live_session_id is qualified: unqualified, it is
  -- ambiguous with this function's own RETURNS TABLE (live_session_id)
  -- output column, and PL/pgSQL raises instead of guessing. The previous
  -- definition had exactly that bug, so every sweep that actually had a
  -- session to expire errored and rolled back.
  if v_expired_ids is not null then
    update public.presentations
    set ended_at = now(), updated_at = now()
    where presentations.ended_at is null
      and presentations.live_session_id = any(v_expired_ids);
  end if;

  return query select unnest(coalesce(v_expired_ids, array[]::uuid[]));
end;
$$;

revoke all on function public.expire_overdue_live_sessions(uuid) from public;
grant execute on function public.expire_overdue_live_sessions(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. present_listing() / create_grading_job(): 60 minutes from the broadcast
-- ---------------------------------------------------------------------
-- Bodies identical to their current definitions
-- (20260824041625_max_live_session_duration.sql and
-- 20261011153042_grading_job_cancellation.sql) except that the duration
-- check's start time is now coalesce(broadcast_started_at, started_at),
-- matching the sweep above. Without this, a broadcast that began up to
-- 90 s after activation would lose its last minute of presenting/grading.

create or replace function public.present_listing(
  p_live_session_id uuid,
  p_listing_id uuid
)
returns table (presentation_id uuid, created boolean)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_session_status public.live_session_status;
  v_started_at timestamptz;
  v_active_presentation_id uuid;
  v_active_listing_id uuid;
  v_new_presentation_id uuid;
begin
  select status, coalesce(broadcast_started_at, started_at) into v_session_status, v_started_at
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

  perform 1
  from public.listings
  where id = p_listing_id
    and supplier_id = auth.uid()
    and status in ('Published', 'OutOfStock');

  if not found then
    raise exception 'Listing not found, not accessible, or not currently presentable.';
  end if;

  select id, listing_id into v_active_presentation_id, v_active_listing_id
  from public.presentations
  where live_session_id = p_live_session_id
    and ended_at is null;

  if found and v_active_listing_id = p_listing_id then
    return query select v_active_presentation_id, false;
    return;
  end if;

  if found then
    update public.presentations
    set ended_at = now(), updated_at = now()
    where id = v_active_presentation_id;
  end if;

  insert into public.presentations (live_session_id, listing_id, started_at, ended_at)
  values (p_live_session_id, p_listing_id, now(), null)
  returning id into v_new_presentation_id;

  return query select v_new_presentation_id, true;
end;
$$;

revoke all on function public.present_listing(uuid, uuid) from public;
grant execute on function public.present_listing(uuid, uuid) to authenticated;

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
  select status, coalesce(broadcast_started_at, started_at) into v_session_status, v_started_at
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
