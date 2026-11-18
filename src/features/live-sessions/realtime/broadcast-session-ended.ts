import { publishToLiveSessionChannel } from './publish-to-live-session-channel'
import { publishSessionEndedToRoom, safely } from './live-room'

// Uses Broadcast, not postgres_changes on live_sessions: the public RLS
// policy stops matching once status becomes 'Ended', which would likely
// suppress the very change event meant to announce it. Callers only call
// this after end_live_session()/expire_overdue_live_sessions() actually
// transitioned the session.
export async function broadcastSessionEnded(liveSessionId: string): Promise<void> {
  await safely('session ended', liveSessionId, () => publishSessionEndedToRoom(liveSessionId))
  await publishToLiveSessionChannel(liveSessionId, 'session_ended', {
    liveSessionId,
  })
}
