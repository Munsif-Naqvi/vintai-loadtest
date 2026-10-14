-- Migration: record the time zone a live session was scheduled in
--
-- scheduled_start_at stays the authoritative instant (timestamptz, UTC).
-- scheduled_time_zone is the supplier's browser IANA zone at scheduling
-- time (e.g. 'Asia/Karachi'): the context the chosen wall-clock time was
-- read in, kept so the session can be shown and re-entered in the
-- supplier's own zone later. It never changes the instant itself and is
-- not read by any lifecycle rule (grace period, expiry, broadcast limits).
--
-- Existing rows are left NULL and their scheduled_start_at is NOT changed.
-- Before this change the server parsed the zone-less datetime-local value
-- in its own process time zone, so a legacy row is only the intended
-- instant if the server that created it ran in the supplier's zone. Rows
-- created through a UTC host (e.g. the deployed app) hold the supplier's
-- wall-clock time labelled as UTC, i.e. shifted by the supplier's offset;
-- rows created through a dev server in the supplier's zone are correct.
-- Nothing in the data distinguishes the two, so no automatic
-- normalization is applied here. See the compatibility notes in the
-- change report for the reviewed, per-row correction this would need, e.g.
-- for a Scheduled row confirmed to have been created through a UTC host by
-- a supplier in Asia/Karachi:
--
--   update public.live_sessions
--      set scheduled_start_at = (scheduled_start_at at time zone 'UTC') at time zone 'Asia/Karachi',
--          scheduled_time_zone = 'Asia/Karachi'
--    where id = '<reviewed id>' and scheduled_time_zone is null;

alter table public.live_sessions
  add column scheduled_time_zone text
    constraint live_sessions_scheduled_time_zone_length
      check (scheduled_time_zone is null or char_length(scheduled_time_zone) between 1 and 64);

comment on column public.live_sessions.scheduled_time_zone is
  'IANA time zone the supplier scheduled in (display/editing context only). NULL for sessions created before it was recorded, and for Go Live Now sessions, whose start is "now".';
