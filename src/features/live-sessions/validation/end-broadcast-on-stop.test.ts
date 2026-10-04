import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../actions/end-live-session', () => ({ endLiveSession: vi.fn() }))

import { endLiveSession } from '../actions/end-live-session'
import { endLiveSessionForExplicitBroadcastStop } from '../actions/end-broadcast-on-stop'

beforeEach(() => {
  vi.mocked(endLiveSession).mockReset()
})

// Sync Broadcast End with Live Session refinement — Test 1 (explicit
// broadcast termination). endLiveSessionForExplicitBroadcastStop is the
// one place BrowserBroadcaster's "Stop Broadcasting" button (the
// authoritative explicit-end point — see that file's own comment)
// connects to the Live Session lifecycle. It is a thin wrapper around
// the EXISTING endLiveSession() action (the same one the separate "End
// Live Session" button already calls) — these tests verify the wrapper
// itself: that it calls through with the right session, and that it
// never throws regardless of what endLiveSession() does. endLiveSession()'s
// own RPC/Cloudflare/broadcast cascade is already covered by
// end-live-session.test.ts and is not re-tested here.
describe('endLiveSessionForExplicitBroadcastStop', () => {
  it('ends the correct live session via the existing endLiveSession() action', async () => {
    vi.mocked(endLiveSession).mockResolvedValue({ success: true })

    await endLiveSessionForExplicitBroadcastStop('session-1')

    expect(endLiveSession).toHaveBeenCalledTimes(1)
    expect(endLiveSession).toHaveBeenCalledWith('session-1', null, expect.any(FormData))
  })

  it('targets only the session that was actually broadcasting, not any other session', async () => {
    vi.mocked(endLiveSession).mockResolvedValue({ success: true })

    await endLiveSessionForExplicitBroadcastStop('session-for-this-broadcast')

    expect(endLiveSession).toHaveBeenCalledWith(
      'session-for-this-broadcast',
      null,
      expect.any(FormData)
    )
    expect(endLiveSession).not.toHaveBeenCalledWith(
      'some-other-session',
      null,
      expect.any(FormData)
    )
  })

  // "Safe if the Live Session is already ended": end_live_session()'s own
  // RPC is a no-op (not an error) when the session isn't currently Live
  // (see end-live-session.test.ts's own "does NOT broadcast if the DB
  // transition failed" case) — endLiveSession() surfaces that as a
  // normal `{ success: false }` result, never a throw. This confirms the
  // wrapper doesn't throw on that result either.
  it('does not throw when the live session was already ended by another path', async () => {
    vi.mocked(endLiveSession).mockResolvedValue({
      success: false,
      error: 'This live session could not be ended. It may not exist, may not belong to you, or may not currently be live.',
    })

    await expect(endLiveSessionForExplicitBroadcastStop('session-1')).resolves.toBeUndefined()
  })

  // "Safe if the broadcast is already ended" (from this function's own
  // side): a second explicit stop (e.g. a double click, or this firing
  // again after an earlier failed attempt) must not throw either — it's
  // just another call through to the same idempotent action.
  it('does not throw on a second call for the same session', async () => {
    vi.mocked(endLiveSession).mockResolvedValue({ success: true })

    await endLiveSessionForExplicitBroadcastStop('session-1')
    await expect(endLiveSessionForExplicitBroadcastStop('session-1')).resolves.toBeUndefined()

    expect(endLiveSession).toHaveBeenCalledTimes(2)
  })

  it('does not throw and is swallowed (logged, not surfaced) if the action itself rejects', async () => {
    vi.mocked(endLiveSession).mockRejectedValue(new Error('network error'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(endLiveSessionForExplicitBroadcastStop('session-1')).resolves.toBeUndefined()
  })
})
