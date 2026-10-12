-- Migration: broadcast startup deadline — 3 minutes, plus one 2-minute extension
--
-- Refines 20261012120000_broadcast_lifecycle_deadlines.sql in place:
--   * the startup window (activation -> first confirmed broadcast) goes
--     from 90 seconds to 180 seconds, still counted from started_at;
--   * the supplier may extend it once, by 120 seconds (5 minutes max).
-- The 60-minute broadcast limit and the 90-second reconnection window are
-- unchanged.
--
-- One startup attempt = one activation. A session is only ever activated
-- once (Scheduled -> Live, or created Live by Go Live Now), so extension
-- usage is tracked per session row: startup_extended_at is NULL until the
-- extension is granted, and is never cleared.
--
-- The startup deadline is derived, never stored, so nothing a client sends
-- can move it except the single, conditional grant below.

alter table public.live_sessions
  add column startup_extended_at timestamptz;

comment on column public.live_sessions.startup_extended_at is
  'When the one-time 2-minute startup extension was granted; NULL if unused.';

-- Single definition of the startup deadline, shared by the heartbeat, the
-- expiry sweep and the extension grant so they can't drift apart.
create or replace function public.broadcast_startup_deadline(
  p_started_at timestamptz,
  p_startup_extended_at timestamptz
)
returns timestamptz
language sql
stable
as $$
  select p_started_at
    + interval '180 seconds'
    + case when p_startup_extended_at is null then interval '0 seconds' else interval '120 seconds' end;
$$;

-- ---------------------------------------------------------------------
-- 1. extend_broadcast_startup(): the one-time extension
-- ---------------------------------------------------------------------
-- One conditional UPDATE, so it is atomic: of any number of concurrent or
-- retried requests, exactly one can match `startup_extended_at is null`.
-- It also requires the session to still be Live, owned by the caller,
-- not yet broadcasting, and inside its current startup deadline, all
-- checked against the database clock. Postgres serializes it with the
-- heartbeat and the expiry sweep on the row lock and re-evaluates the
-- losing statement's WHERE clause, so:
--   * an extension after the sweep expired the session matches nothing;
--   * an extension after the first heartbeat (broadcast started) matches
--     nothing; a heartbeat after an extension is still accepted;
--   * a sweep after a granted extension re-checks the extended deadline.
-- Returns no row when refused; the caller reads the session back to tell
-- the supplier why and show the authoritative state.
create or replace function public.extend_broadcast_startup(
  p_live_session_id uuid
)
returns table (
  started_at timestamptz,
  startup_extended_at timestamptz,
  server_now timestamptz
)
language plpgsql
security invoker
set search_path = public
as $$
begin
  return query
  update public.live_sessions ls
  set startup_extended_at = now(),
      updated_at = now()
  where ls.id = p_live_session_id
    and ls.supplier_id = auth.uid()
    and ls.status = 'Live'
    and ls.started_at is not null
    and ls.broadcast_started_at is null
    and ls.startup_extended_at is null
    and public.broadcast_startup_deadline(ls.started_at, ls.startup_extended_at) > now()
  returning ls.started_at, ls.startup_extended_at, now();
end;
$$;

revoke all on function public.extend_broadcast_startup(uuid) from public;
grant execute on function public.extend_broadcast_startup(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Heartbeat and expiry sweep: same bodies, new startup deadline
-- ---------------------------------------------------------------------
-- Identical to 20261012120000_broadcast_lifecycle_deadlines.sql except that
-- the startup check uses broadcast_startup_deadline() instead of
-- started_at + 90 seconds.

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
        and public.broadcast_startup_deadline(ls.started_at, ls.startup_extended_at) > now())
      or (ls.broadcast_started_at is not null
        and ls.broadcast_started_at + interval '60 minutes' > now()
        and ls.broadcast_last_seen_at + interval '95 seconds' > now())
    )
  returning ls.broadcast_started_at, ls.broadcast_last_seen_at, now();
end;
$$;

revoke all on function public.record_broadcast_heartbeat(uuid) from public;
grant execute on function public.record_broadcast_heartbeat(uuid) to authenticated;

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
          and public.broadcast_startup_deadline(started_at, startup_extended_at) <= now())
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
