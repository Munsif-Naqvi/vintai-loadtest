import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('./actions/expire-live-session', () => ({ expireLiveSessionIfDue: vi.fn() }))
vi.mock('./actions/extend-broadcast-startup', () => ({ extendBroadcastStartup: vi.fn() }))
import { BroadcastStartupCountdown } from '../components/broadcast-startup-countdown'

// First paint only (static render): the remaining time is fixed by the
// deadline and the clock offset, so no timers are needed.
function render(remainingMs: number, extensionUsed = false, clockOffsetMs = 0) {
  return renderToStaticMarkup(
    <BroadcastStartupCountdown
      sessionId="s1"
      deadlineMs={Date.now() + clockOffsetMs + remainingMs}
      clockOffsetMs={clockOffsetMs}
      extensionUsed={extensionUsed}
      onTimingUpdate={() => {}}
    />
  )
}

describe('BroadcastStartupCountdown', () => {
  it('1. new attempt: 3:00 shown, clearly waiting for broadcast (not broadcasting)', () => {
    const html = render(180_000)
    expect(html).toContain('Waiting for broadcast to start. Not broadcasting yet. Start broadcasting within 3:00')
    expect(html).toContain('role="status"')
    expect(html).not.toContain('Extend by 2 minutes')
  })

  it('2. no prompt at 31 s remaining', () => {
    expect(render(31_000)).not.toContain('Extend by 2 minutes')
  })

  it('server render in the final 30 s: the reminder, not the prompt (the prompt appears once hydrated — see the browser run)', () => {
    const html = render(30_000)
    expect(html).not.toContain('role="alertdialog"')
    expect(html).toContain('Start broadcasting now. Not broadcasting yet. This session will end in 0:30')
  })

  it('6. once the extension is used, no prompt — only the reminder and a used note', () => {
    const html = render(25_000, true)
    expect(html).not.toContain('Extend by 2 minutes')
    expect(html).toContain('Start broadcasting now. Not broadcasting yet. This session will end in 0:25')
    expect(html).toContain('Extension used: 2 minutes were added. No further extensions are available.')
  })

  it('3. after a successful extension the countdown shows the extended time', () => {
    const html = render(145_000, true)
    expect(html).toContain('Start broadcasting within 2:25')
    expect(html).toContain('Extension used')
  })

  it('7. refreshed into the final 30 s: uses the server clock for the remaining time', () => {
    expect(render(20_000, false, -300_000)).toContain('This session will end in 0:20')
  })
})
