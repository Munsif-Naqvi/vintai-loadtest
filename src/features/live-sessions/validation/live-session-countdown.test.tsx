import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('../actions/expire-live-session', () => ({ expireLiveSessionIfDue: vi.fn() }))

import { LiveSessionCountdown } from '../components/live-session-countdown'

// Static render of the first paint; the countdown math is fixed by the
// deadline and the clock offset, so no timers are needed.
function render(kind: 'duration' | 'recovery', remainingMs: number, clockOffsetMs = 0) {
  return renderToStaticMarkup(
    <LiveSessionCountdown
      sessionId="s"
      kind={kind}
      deadlineMs={Date.now() + clockOffsetMs + remainingMs}
      clockOffsetMs={clockOffsetMs}
      onExpired={() => {}}
    />
  )
}

describe('LiveSessionCountdown', () => {
  it('duration: remaining broadcast time', () => {
    expect(render('duration', 42 * 60_000 + 5_000)).toContain('42:05 broadcast time remaining')
  })

  it('recovery: reconnect deadline, remaining broadcast time unchanged', () => {
    const html = render('recovery', 61_000)
    expect(html).toContain('Reconnect within 1:01')
    expect(html).toContain('remaining broadcast time is unchanged')
  })

  it('12. uses the server clock: a device clock 2 minutes fast does not shorten the countdown', () => {
    expect(render('recovery', 75_000, -120_000)).toContain('1:15')
  })
})
