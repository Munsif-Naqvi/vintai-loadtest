-- Migration: Realtime Authorization for the live-grading-result Broadcast
-- channel.
--
-- Security review finding (2026-08-16): Supabase Realtime Broadcast
-- channels are open pub/sub by default — subscribable AND publishable by
-- any client holding the public anon key — unless a channel is marked
-- private (`{ config: { private: true } }`) AND RLS policies exist on
-- realtime.messages governing that topic. Neither existed before this
-- migration. Concretely, this meant any client (not just our own server)
-- could forge a 'grading_result' broadcast on any live session's channel
-- with an arbitrary payload, and every viewer would display it as
-- legitimate — a real integrity/spoofing gap, not a hypothetical one.
--
-- This does NOT touch grading_jobs, presentations, or live_sessions RLS —
-- those remain exactly as locked. realtime.messages is a separate,
-- Realtime-system-owned table; these policies only govern who may
-- publish/subscribe to Broadcast topics matching our 'live-session:*'
-- naming convention, and have no bearing on any other table's access.
--
-- realtime.messages is expected to already have RLS enabled by Supabase's
-- own Realtime Authorization feature setup — this migration only adds
-- policies, it does not attempt to alter ownership or RLS-enablement on a
-- system-managed table this project does not own. This should be
-- confirmed against the live project after applying (see the
-- accompanying report) rather than assumed.
--
-- Topic parsing: our channel names are literally 'live-session:{uuid}'.
-- realtime.topic() returns that full string for the topic currently being
-- evaluated; split_part(..., ':', 2) extracts the uuid portion.

-- SELECT (subscribe): left permissive for our topic namespace — any
-- caller, authenticated or anonymous, may subscribe to a
-- 'live-session:*' channel. This matches the reviewed, explicit product
-- intent: grading results are meant to be visible to any viewer of a
-- public live stream, the same way the stream itself and its Presentation
-- are already publicly readable (live_sessions_select_public,
-- presentations_select_public). This policy does not grant any broader
-- access — it is scoped to the 'live-session:' topic prefix only.
create policy "live_session_broadcast_select_public"
  on realtime.messages
  for select
  to public
  using (
    realtime.topic() like 'live-session:%'
  );

-- INSERT (publish): the actual fix. Only a caller who owns the
-- live_sessions row named in the topic — i.e. the supplier actually
-- running that session — may publish to it. This is the same explicit
-- ownership-check pattern already used throughout this project
-- (present_listing(), create_grading_job(), etc.), applied here to a
-- Realtime-system table instead of a domain table. An unrelated client
-- connecting directly to Supabase Realtime (bypassing our Next.js server
-- entirely) can no longer publish a forged 'grading_result' event, since
-- it cannot satisfy this check for a session it doesn't own.
create policy "live_session_broadcast_insert_owner_only"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.topic() like 'live-session:%'
    and exists (
      select 1
      from public.live_sessions
      where live_sessions.id = split_part(realtime.topic(), ':', 2)::uuid
        and live_sessions.supplier_id = auth.uid()
    )
  );