-- Migration: 60-minute maximum live session duration
--
-- === Design decision: reuses the existing 'Expired' status ===
--
-- live_session_status already has four values, not three:
-- ('Scheduled', 'Live', 'Ended', 'Expired'). 'Expired' already exists
-- and is already used for one case (a Scheduled session that went stale
-- without ever starting — see 20260802002100_expire_stale_live_sessions_cron.sql).
-- This migration reuses the SAME value for the "started, then ran out of
-- time" case, rather than inventing a new status or a "reason" column.
-- Semantically these are the same category of event — the system
-- automatically closed the session due to a deadline, as opposed to
-- 'Ended', which means the supplier explicitly chose to stop. This
-- also directly serves the supplier UX requirement (an automatic-limit
-- message, distinct from a manual end) for free, from data that already
-- exists.
--
-- === Design decision: reuses existing pg_cron infrastructure ===
--
-- pg_cron (1.6.4) is already enabled and already has a working,
-- currently-running job in this exact codebase (see the same file
-- referenced above). This is the "Preferred" path this milestone's spec
-- describes — a suitable scheduled mechanism already exists, so it is
-- used, not re-invented.
--
-- === Honest limitation, stated here and in the final report ===
--
-- The cron sweep below can only perform pure-SQL work: flipping status
-- to 'Expired' and closing presentations. It CANNOT call the Cloudflare
-- API (delete the live input) or publish a Realtime Broadcast event —
-- both are HTTP-level operations only the TypeScript layer can perform,
-- and adding an HTTP-calling extension (pg_net) purely to close this
-- gap would be exactly the kind of new infrastructure this milestone's
-- spec says to stop and avoid introducing. Instead, the SAME cascade
-- endLiveSession already performs (RPC, then broadcast, then Cloudflare
-- cleanup) is triggered automatically by the supplier's own browser
-- when its local countdown reaches the deadline (see
-- expire-live-session.ts) — covering the normal case, since the
-- supplier's browser is open for essentially the entire duration by
-- definition (they are the one broadcasting). The cron sweep exists as
-- the reliability backstop for the case the browser is gone too (crash/
-- close right at the deadline): it guarantees the DATABASE is correct
-- and any fresh page load reflects the true state, even though already-
-- connected viewers in that specific edge case won't receive an
-- immediate realtime push until they reload. This tradeoff is
-- deliberate, not an oversight.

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
      and started_at + interval '60 minutes' <= now()
      and (p_live_session_id is null or id = p_live_session_id)
    returning id
  )
  select array_agg(id) into v_expired_ids from expired;

  if v_expired_ids is not null then
    update public.presentations
    set ended_at = now(), updated_at = now()
    where ended_at is null
      and live_session_id = any(v_expired_ids);
  end if;

  return query select unnest(coalesce(v_expired_ids, array[]::uuid[]));
end;
$$;

-- Granted broadly to authenticated, not scoped to the owning supplier —
-- deliberate, and safe: the WHERE clause above only ever transitions a
-- session that is GENUINELY already past its own deadline. A caller
-- naming someone else's session_id cannot force an early expiration or
-- change anything that wasn't already going to happen; the only
-- possible effect is correctly enforcing a rule that was due regardless
-- of who triggered the check. No ownership check was added on top of
-- this for that reason.
revoke all on function public.expire_overdue_live_sessions(uuid) from public;
grant execute on function public.expire_overdue_live_sessions(uuid) to authenticated;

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

  insert into public.grading_jobs (presentation_id, status)
  values (v_active_presentation_id, 'Pending')
  returning id into v_new_grading_job_id;

  return query select v_new_grading_job_id;
end;
$$;

revoke all on function public.create_grading_job(uuid) from public;
grant execute on function public.create_grading_job(uuid) to authenticated;

-- Every 30 seconds — deliberately tighter than the existing hourly
-- stale-Scheduled-session job, since this feature expects enforcement
-- close to the actual 60:00 mark. cron.schedule's named upsert makes
-- reapplying this migration safe (see the existing hourly job's comment).
select cron.schedule(
  'expire-overdue-live-sessions',
  '30 seconds',
  $$ select public.expire_overdue_live_sessions(); $$
);