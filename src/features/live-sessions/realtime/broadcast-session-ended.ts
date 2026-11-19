import { publishSessionEndedToRoom, safely } from './live-room'

// Tells every viewer the session is over, through the session's live room
// (they get the final state, then are disconnected). Callers only call
// this after end_live_session()/expire_overdue_live_sessions() actually
// transitioned the session. Never throws.
export async function broadcastSessionEnded(liveSessionId: string): Promise<void> {
  await safely('session ended', liveSessionId, () => publishSessionEndedToRoom(liveSessionId))
}
