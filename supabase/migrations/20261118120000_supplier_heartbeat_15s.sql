-- Migration: supplier heartbeat every 15 s; recovery deadline 15 s + 90 s
--
-- Each live supplier's browser sent a "still broadcasting" heartbeat every
-- 5 s, each one a database write: 1,000 live suppliers made 200 writes a
-- second just to say they were still there. The heartbeat is now every 15 s
-- (BROADCAST_HEARTBEAT_INTERVAL_MS in
-- src/features/live-sessions/broadcast-lifecycle.ts).
--
-- The recovery deadline is last heartbeat + one interval + the 90 s recovery
-- window (getBroadcastDeadlines). It was 5 s + 90 s = 95 s; it is now
-- 15 s + 90 s = 105 s, so a supplier whose connection drops still gets the
-- same 90 s to come back. Both functions that enforce it change only that
-- interval:
--   record_broadcast_heartbeat()   accepts a heartbeat only inside it
--   expire_overdue_live_sessions() ends a session once it has passed
--                                  (also run by the 30-second pg_cron sweep)
--
-- Bodies, security and grants are otherwise exactly as last defined:
-- record_broadcast_heartbeat in 20261016180000_security_hardening.sql,
-- expire_overdue_live_sessions in 20261012222353_broadcast_startup_extension.sql.
--
-- Either deploy order is safe: old 5 s heartbeats under the new 105 s
-- window are only more lenient; new 15 s heartbeats under the old 95 s
-- window still arrive well inside it.

-- Body as in 20261012222353_broadcast_startup_extension.sql.
create or replace function public.record_broadcast_heartbeat(
  p_live_session_id uuid
)
returns table (
  broadcast_started_at timestamptz,
  broadcast_last_seen_at timestamptz,
  server_now timestamptz
)
language plpgsql
security definer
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
        and ls.broadcast_last_seen_at + interval '105 seconds' > now())
    )
    and exists (
      select 1 from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  returning ls.broadcast_started_at, ls.broadcast_last_seen_at, now();
end;
$$;

revoke all on function public.record_broadcast_heartbeat(uuid) from public, anon;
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
          and broadcast_last_seen_at + interval '105 seconds' <= now())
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
