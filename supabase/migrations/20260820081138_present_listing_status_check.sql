-- Migration: present_listing() must reject non-public listings
--
-- Bug found during manual testing: a supplier could successfully present
-- a Draft or Archived listing. present_listing()'s listing check was
-- ownership-only:
--
--   perform 1 from public.listings
--   where id = p_listing_id and supplier_id = auth.uid();
--
-- No status condition at all. The Presentation row was created
-- successfully, but the reseller-facing viewer correctly refused to show
-- it (getPublishedListingById/listings_select_published both filter to
-- Published/OutOfStock only) — so the supplier appeared to be presenting
-- something, while every viewer saw "No item is currently being
-- presented." The viewer side was working exactly as designed; this was
-- the actual gap.
--
-- Published and OutOfStock are both allowed (OutOfStock is a legitimate,
-- still-public listing state — a supplier may reasonably present a
-- sold-out item, e.g. to explain why it's unavailable, or ahead of a
-- restock). Draft and Archived are rejected — those were never meant to
-- be shown to anyone but the owning supplier.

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

  -- The listing must belong to the caller AND be in a publicly
  -- presentable state. This is the actual fix — previously ownership
  -- only, which let a Draft/Archived listing be presented even though
  -- no viewer could ever see it.
  perform 1
  from public.listings
  where id = p_listing_id
    and supplier_id = auth.uid()
    and status in ('Published', 'OutOfStock');

  if not found then
    raise exception 'Listing not found, not accessible, or not currently presentable.';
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