-- Migration: security hardening (2026-10-16 security review)
--
-- Closes three issues found in a full-project security review. Every one
-- came from a table-wide UPDATE/INSERT privilege that let a client write
-- columns no product flow ever meant it to write directly:
--
-- 1. public.users: `grant update on public.users to authenticated`
--    (20261015232623_explicit_api_grants.sql) plus users_update_own
--    (ownership only) let any signed-in user PATCH their own row through
--    the REST API, including role, status and
--    supplier_verification_status. A reseller could make themselves a
--    Verified supplier, bypassing the manual verification every
--    supplier gate in the app relies on. Fix: column-level UPDATE,
--    limited to the two columns the settings page writes.
--
-- 2. public.live_sessions: live_sessions_update_own let a verified
--    supplier write any column of their own session, including
--    cloudflare_stream_id (publicly readable for Scheduled/Live sessions)
--    and the lifecycle columns. Pointing their own session at another
--    supplier's live input made getLiveSessionIngest() return that
--    supplier's stream key (broadcast hijack) and endLiveSession() delete
--    their live input. Resetting broadcast_started_at also defeated the
--    60-minute cap. Fix: clients can no longer UPDATE live_sessions
--    columns directly, and can only INSERT the columns a scheduled
--    session needs. Status/stream writes happen through the service role
--    (start/go-live actions, after their own checks) or through the
--    SECURITY DEFINER RPCs below.
--
-- 3. public.presentations: presentations_insert_own/_update_own let a
--    supplier write presentations directly, skipping present_listing()'s
--    listing ownership/status and duration checks. The app only ever
--    writes presentations through present_listing(), so direct writes
--    are removed.
--
-- 4. realtime.messages: live_session_broadcast_insert_owner_only let the
--    session owner publish any event on their own channel, including a
--    forged 'grading_result' (the supplier is the party being verified).
--    The server now publishes with the service role after its own
--    ownership checks, so the client publish policy is dropped.
--
-- The four live-session RPCs that previously ran as SECURITY INVOKER and
-- depended on the removed UPDATE/INSERT privileges are recreated as
-- SECURITY DEFINER. Their bodies are unchanged apart from an explicit
-- Verified-supplier check, which RLS (live_sessions_update_own /
-- presentations_insert_own) used to provide. Ownership is still checked
-- explicitly against auth.uid(), and every state change is still the same
-- single conditional UPDATE.

-- =========================================================================
-- 1. users: only display_name and avatar_url are client-writable
-- =========================================================================

revoke update on public.users from anon, authenticated;
grant update (display_name, avatar_url) on public.users to authenticated;

-- =========================================================================
-- 2. live_sessions: no direct client UPDATE; INSERT limited to scheduling
--    columns (status defaults to 'Scheduled'; stream id and lifecycle
--    timestamps can't be supplied)
-- =========================================================================

revoke insert, update on public.live_sessions from anon, authenticated;
grant insert (supplier_id, title, scheduled_start_at, scheduled_time_zone)
  on public.live_sessions to authenticated;

-- startLiveSession() / goLiveNow() write status, started_at and
-- cloudflare_stream_id with the service role, after their own
-- verification, ownership and go-live checks.
grant select, insert, update on public.live_sessions to service_role;

-- =========================================================================
-- 3. presentations: written only through present_listing()
-- =========================================================================

revoke insert, update on public.presentations from anon, authenticated;
drop policy if exists "presentations_insert_own" on public.presentations;
drop policy if exists "presentations_update_own" on public.presentations;

-- =========================================================================
-- 4. realtime: only the server (service role) publishes live-session events
-- =========================================================================

drop policy if exists "live_session_broadcast_insert_owner_only" on realtime.messages;

-- =========================================================================
-- 5. RPCs that wrote live_sessions/presentations as the caller:
--    SECURITY INVOKER -> SECURITY DEFINER, plus an explicit Verified check
-- =========================================================================

-- Body as in 20260824021104_live_viewer_presence.sql.
create or replace function public.end_live_session(
  p_live_session_id uuid
)
returns table (ended boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_id uuid;
begin
  update public.live_sessions
  set status = 'Ended', ended_at = now(), updated_at = now()
  where id = p_live_session_id
    and supplier_id = auth.uid()
    and status = 'Live'
    and exists (
      select 1 from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  returning id into v_updated_id;

  if v_updated_id is null then
    return query select false;
    return;
  end if;

  update public.presentations
  set ended_at = now(), updated_at = now()
  where live_session_id = p_live_session_id
    and ended_at is null;

  delete from public.live_session_viewers
  where live_session_id = p_live_session_id;

  return query select true;
end;
$$;

revoke all on function public.end_live_session(uuid) from public, anon;
grant execute on function public.end_live_session(uuid) to authenticated;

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
        and ls.broadcast_last_seen_at + interval '95 seconds' > now())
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

-- Body as in 20261012222353_broadcast_startup_extension.sql.
create or replace function public.extend_broadcast_startup(
  p_live_session_id uuid
)
returns table (
  started_at timestamptz,
  startup_extended_at timestamptz,
  server_now timestamptz
)
language plpgsql
security definer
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
    and exists (
      select 1 from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  returning ls.started_at, ls.startup_extended_at, now();
end;
$$;

revoke all on function public.extend_broadcast_startup(uuid) from public, anon;
grant execute on function public.extend_broadcast_startup(uuid) to authenticated;

-- Body as in 20261012210229_broadcast_lifecyle_deadlines.sql.
create or replace function public.present_listing(
  p_live_session_id uuid,
  p_listing_id uuid
)
returns table (presentation_id uuid, created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_status public.live_session_status;
  v_started_at timestamptz;
  v_active_presentation_id uuid;
  v_active_listing_id uuid;
  v_new_presentation_id uuid;
begin
  if not exists (
    select 1 from public.users
    where users.id = auth.uid()
      and users.supplier_verification_status = 'Verified'
  ) then
    raise exception 'Live session not found or not accessible.';
  end if;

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

revoke all on function public.present_listing(uuid, uuid) from public, anon;
grant execute on function public.present_listing(uuid, uuid) to authenticated;
