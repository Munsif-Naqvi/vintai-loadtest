import { createClient } from '@/lib/supabase/server'
import { publishToLiveSessionChannel } from './publish-to-live-session-channel'

// Uses Broadcast, not postgres_changes on live_sessions: the public RLS
// policy stops matching once status becomes 'Ended', which would likely
// suppress the very change event meant to announce it. The existing
// realtime.messages policy already authorizes this event.
export async function broadcastSessionEnded(liveSessionId: string): Promise<void> {
  const supabase = await createClient()
  await publishToLiveSessionChannel(supabase, liveSessionId, 'session_ended', {
    liveSessionId,
  })
}