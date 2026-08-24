-- Migration: ephemeral live viewer presence/count
--
-- Deliberately the smallest reliable architecture that fits this
-- project's existing conventions — a plain Postgres table (not Redis,
-- not a new external service, not Supabase Realtime Presence as the
-- source of truth), accessed exclusively through SECURITY DEFINER RPCs
-- (matching present_listing/fulfill_order/ship_order's own convention),
-- with anon execute grants since viewers are explicitly unauthenticated.
--
-- === Ephemeral, not historical ===
--
-- This table intentionally has no user_id, no watch-duration tracking,
-- no analytics columns — a row represents exactly one currently-active
-- viewing session and nothing more. "Ephemeral" is enforced two ways,
-- neither of which requires new scheduled infrastructure (no pg_cron):
--   1. Read-time filtering: get_live_session_viewer_count() only ever
--      counts rows with a recent last_seen_at — an expired row simply
--      isn't counted, with no delay waiting on any cleanup job.
--   2. Piggybacked cleanup: every register/heartbeat/count call for a
--      given session opportunistically deletes THAT session's expired
--      rows first. Since heartbeats happen ~every 10s per active
--      viewer and count reads happen ~every 5-10s from both supplier
--      and reseller UIs, cleanup happens naturally and frequently
--      during normal operation, with no new scheduled job required.
--   3. For the one gap piggybacking can't cover — a session that ends
--      and has zero further activity — end_live_session() is updated
--      below to explicitly delete that session's remaining viewer rows,
--      so nothing is left permanently orphaned once a session is over.
create table public.live_session_viewers (
  viewer_token uuid primary key default gen_random_uuid(),
  live_session_id uuid not null references public.live_sessions (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

create index live_session_viewers_session_idx
  on public.live_session_viewers (live_session_id, last_seen_at);

alter table public.live_session_viewers enable row level security;
alter table public.live_session_viewers force row level security;

-- No direct table policies at all — every read and write goes through
-- the RPCs below, which are SECURITY DEFINER and therefore bypass RLS
-- internally by design. This mirrors how this project already treats
-- orders: RLS enabled and forced, but all non-trivial mutation logic
-- funneled through RPCs rather than raw policies, especially here where
-- the caller has no auth.uid() at all to write a meaningful policy
-- against in the first place.

create or replace function public.register_live_session_viewer(
  p_live_session_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token uuid;
begin
  if not exists (
    select 1 from public.live_sessions
    where id = p_live_session_id
      and status in ('Scheduled', 'Live')
  ) then
    return null;
  end if;

  delete from public.live_session_viewers
  where live_session_id = p_live_session_id
    and last_seen_at < now() - interval '30 seconds';

  insert into public.live_session_viewers (live_session_id)
  values (p_live_session_id)
  returning viewer_token into v_token;

  return v_token;
end;
$$;

revoke all on function public.register_live_session_viewer(uuid) from public;
grant execute on function public.register_live_session_viewer(uuid) to anon, authenticated;

create or replace function public.heartbeat_live_session_viewer(
  p_viewer_token uuid,
  p_live_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_token uuid;
begin
  delete from public.live_session_viewers
  where live_session_id = p_live_session_id
    and last_seen_at < now() - interval '30 seconds';

  update public.live_session_viewers
  set last_seen_at = now()
  where viewer_token = p_viewer_token
    and live_session_id = p_live_session_id
  returning viewer_token into v_updated_token;

  return v_updated_token is not null;
end;
$$;

revoke all on function public.heartbeat_live_session_viewer(uuid, uuid) from public;
grant execute on function public.heartbeat_live_session_viewer(uuid, uuid) to anon, authenticated;

create or replace function public.get_live_session_viewer_count(
  p_live_session_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  delete from public.live_session_viewers
  where live_session_id = p_live_session_id
    and last_seen_at < now() - interval '30 seconds';

  select count(*) into v_count
  from public.live_session_viewers
  where live_session_id = p_live_session_id;

  return v_count;
end;
$$;

revoke all on function public.get_live_session_viewer_count(uuid) from public;
grant execute on function public.get_live_session_viewer_count(uuid) to anon, authenticated;

create or replace function public.unregister_live_session_viewer(
  p_viewer_token uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.live_session_viewers
  where viewer_token = p_viewer_token;
end;
$$;

revoke all on function public.unregister_live_session_viewer(uuid) from public;
grant execute on function public.unregister_live_session_viewer(uuid) to anon, authenticated;

-- end_live_session(): same signature/security mode/existing logic,
-- with viewer-presence cleanup added — the one gap piggybacked cleanup
-- can't reach on its own, since nothing continues calling
-- register/heartbeat/count for a session once it's ended.
create or replace function public.end_live_session(
  p_live_session_id uuid
)
returns table (ended boolean)
language plpgsql
security invoker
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

revoke all on function public.end_live_session(uuid) from public;
grant execute on function public.end_live_session(uuid) to authenticated;