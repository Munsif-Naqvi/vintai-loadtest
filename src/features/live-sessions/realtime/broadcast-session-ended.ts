import { createClient } from '@/lib/supabase/server'
import { publishToLiveSessionChannel } from './publish-to-live-session-channel'

// Notifies viewers that a live session has ended (Milestone E), via the
// same 'live-session:{id}' Broadcast channel grading results already
// use — not postgres_changes on live_sessions. This is deliberate:
// live_sessions_select_public only permits reads while
// status in ('Scheduled', 'Live') — confirmed by inspecting that policy
// before writing this. The moment end_live_session() flips status to
// 'Ended', the row fails that policy's condition, which would very
// likely suppress the very change event meant to notify viewers of that
// transition (RLS is evaluated against the row's new state). Broadcast
// has no such dependency on the row remaining visible.
//
// No new RLS was needed for this: the existing Realtime Authorization
// policy on realtime.messages (see the 2026-08-16 security-review
// migration) checks topic + caller ownership, not event name, so it
// already authorizes this event on the same channel.
export async function broadcastSessionEnded(liveSessionId: string): Promise<void> {
  const supabase = await createClient()
  await publishToLiveSessionChannel(supabase, liveSessionId, 'session_ended', {
    liveSessionId,
  })
}