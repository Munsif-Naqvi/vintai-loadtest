-- Migration: Presentation switching (atomic) + one-active-presentation
-- invariant + extending live session ending to close its presentation

-- =========================================================================
-- 1. Database-level invariant: at most one active Presentation per
--    Live Session. Backstops present_listing()'s own end-then-insert
--    logic below, same pattern as listing_media's one-cover-per-listing
--    partial unique index.
-- =========================================================================

create unique index presentations_one_active_per_live_session
  on public.presentations (live_session_id)
  where ended_at is null;

-- =========================================================================
-- 2. present_listing(): atomically ends the current active Presentation
--    (if any) and creates a new one, or no-ops if the selected listing is
--    already active. SECURITY INVOKER: runs as the calling authenticated
--    user, so existing RLS policies on live_sessions/listings/presentations
--    still apply to every read and write inside this function — it adds
--    atomicity and business logic, it does not bypass row security.
--
--    Ownership is NOT inferred from row visibility alone: both
--    live_sessions and listings have public-read RLS policies (Live
--    sessions and Published listings are publicly visible), so a plain
--    "select ... where id = x" could succeed for a non-owned row. Every
--    lookup below explicitly requires supplier_id = auth.uid() in
--    addition to whatever RLS already allows.
-- =========================================================================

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
  v_active_presentation_id uuid;
  v_active_listing_id uuid;
  v_new_presentation_id uuid;
begin
  -- The live session must belong to the caller and currently be Live.
  select status into v_session_status
  from public.live_sessions
  where id = p_live_session_id
    and supplier_id = auth.uid();

  if not found then
    raise exception 'Live session not found or not accessible.';
  end if;

  if v_session_status <> 'Live' then
    raise exception 'This live session is not currently live.';
  end if;

  -- The listing must belong to the caller.
  perform 1
  from public.listings
  where id = p_listing_id
    and supplier_id = auth.uid();

  if not found then
    raise exception 'Listing not found or not accessible.';
  end if;

  -- Find the currently active presentation for this session, if any.
  select id, listing_id into v_active_presentation_id, v_active_listing_id
  from public.presentations
  where live_session_id = p_live_session_id
    and ended_at is null;

  if found and v_active_listing_id = p_listing_id then
    -- Same listing already active: no-op, not an error.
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

-- =========================================================================
-- 3. end_live_session(): atomically transitions Live -> Ended AND closes
--    the session's active Presentation (if any) in the same function
--    call, so the application can never observe an Ended session with a
--    still-active Presentation. Ownership + current-status conditions are
--    enforced directly in the UPDATE's WHERE clause (no separate
--    read-then-write), matching the existing endLiveSession application
--    logic this replaces — Scheduled -> Expired is untouched, this
--    function only ever transitions Live -> Ended.
-- =========================================================================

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

  return query select true;
end;
$$;

revoke all on function public.end_live_session(uuid) from public;
grant execute on function public.end_live_session(uuid) to authenticated;