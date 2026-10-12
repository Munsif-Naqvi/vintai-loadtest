'use server'

import { endLiveSession } from './end-live-session'

// Called from BrowserBroadcaster's stopBroadcast() (never on
// connection_lost). Ends the session via endLiveSession(), like the
// auto-expiry path. Failures are swallowed: the WHIP connection is
// already closed, endLiveSession() is a no-op on an already-ended
// session, and the one-hour auto-expiry is the backstop if this call
// never lands.
export async function endLiveSessionForExplicitBroadcastStop(sessionId: string): Promise<void> {
  try {
    await endLiveSession(sessionId, null, new FormData())
  } catch (error) {
    console.error(
      `Failed to end live session ${sessionId} after an explicit broadcast stop:`,
      error
    )
  }
}
