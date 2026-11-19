-- Migration: retire the per-viewer presence functions
--
-- Viewers are now counted by the session's live room (live-rooms/ Worker:
-- its open WebSocket connections), not by database rows. The app no
-- longer calls these four functions; each viewer used to call two of them
-- every 7–10 seconds, which at 10,000 viewers meant about 2,400 database
-- writes a second.
--
-- Revoking EXECUTE (rather than dropping) is the smallest safe change:
-- end_live_session() still clears public.live_session_viewers, so the
-- table and the functions stay, but nobody can call the functions any
-- more. In particular, anonymous callers can no longer write rows through
-- register_live_session_viewer().
--
-- DEPLOY ORDER: deploy the app code that stops calling these FIRST, then
-- apply this migration. Applied before the code, viewers still on the old
-- watch page would get errors from their presence calls (their video and
-- the page itself would keep working).

revoke execute on function public.register_live_session_viewer(uuid) from anon, authenticated;
revoke execute on function public.heartbeat_live_session_viewer(uuid, uuid) from anon, authenticated;
revoke execute on function public.get_live_session_viewer_count(uuid) from anon, authenticated;
revoke execute on function public.unregister_live_session_viewer(uuid) from anon, authenticated;
