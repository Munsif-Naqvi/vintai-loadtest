-- Migration: schedule automatic Scheduled -> Expired live session expiration
--
-- pg_cron (1.6.4) is already enabled on this project; this migration does
-- not create the extension.
--
-- Idempotency: cron.schedule(job_name, schedule, command) — the named
-- three-argument overload — upserts by job name: if a job called
-- 'expire-stale-live-sessions' already exists, pg_cron updates its
-- schedule/command in place instead of creating a second job. Reapplying
-- this migration is therefore safe and does not produce duplicate jobs.
--
-- The scheduled command mirrors the exact UPDATE specified for this
-- milestone. It only ever touches rows that are BOTH status = 'Scheduled'
-- AND more than 12 hours past scheduled_start_at — Live, Ended, and
-- already-Expired rows, along with Scheduled rows still inside (or ahead
-- of) their grace window, are never matched by this WHERE clause and are
-- left untouched. Running it repeatedly is safe: once a row's status is
-- 'Expired' it no longer matches status = 'Scheduled', so later runs are
-- no-ops for that row.

CREATE EXTENSION IF NOT EXISTS pg_cron;

select cron.schedule(
  'expire-stale-live-sessions',
  '0 * * * *', -- hourly, on the hour
  $$
  update public.live_sessions
  set
    status = 'Expired',
    updated_at = now()
  where
    status = 'Scheduled'
    and scheduled_start_at < now() - interval '12 hours';
  $$
);