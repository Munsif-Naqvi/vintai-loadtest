-- Migration: store the WHEP playback URL on the live session
--
-- Every watch-page load asked Cloudflare's API for the live input just to
-- read its playback URL. At 10,000 viewers joining that is 10,000
-- identical API calls, against an account-wide Cloudflare API rate limit
-- (loadtest/README.md, docs/live-sessions.md).
--
-- The URL is fixed for the life of a live input, so startLiveSession() and
-- goLiveNow() now save it when they create the input, in the same
-- service-role write that sets cloudflare_stream_id, and the watch page
-- reads it from here. Sessions started before this migration have NULL
-- and keep the Cloudflare lookup until they end (at most 60 minutes).
--
-- Access: the URL is what every viewer's player is given anyway, so it is
-- readable wherever the session row is (live_sessions' existing table-level
-- SELECT grant and public-read policy). Clients still can't write it: their
-- INSERT grant is column-limited (20261016180000_security_hardening.sql)
-- and they have no UPDATE.

alter table public.live_sessions
  add column webrtc_playback_url text;

comment on column public.live_sessions.webrtc_playback_url is
  'Cloudflare WHEP playback URL, saved when the live input is created. NULL for sessions started before 2026-11-16, which fall back to a Cloudflare lookup.';
