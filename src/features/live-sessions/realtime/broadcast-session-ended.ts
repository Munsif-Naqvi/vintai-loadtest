import { publishAfterResponse, publishSessionEndedToRoom } from './live-room'

// Tells every viewer the session is over, through the session's live room
// (they get the final state, then are disconnected). Callers only call
// this after end_live_session()/expire_overdue_live_sessions() actually
// transitioned the session. Never throws, and the caller doesn't wait for
// the room: the publish starts now and runs alongside the response.
export async function broadcastSessionEnded(liveSessionId: string): Promise<void> {
  await publishAfterResponse('session ended', liveSessionId, () => publishSessionEndedToRoom(liveSessionId))
}
