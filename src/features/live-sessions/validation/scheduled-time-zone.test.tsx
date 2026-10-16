import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// Fixed clock and explicit zones; nothing depends on the machine's zone.
const NOW = new Date('2026-10-14T09:00:00.000Z')
const KARACHI = 'Asia/Karachi'
const LONDON = 'Europe/London'
const ROME = 'Europe/Rome'

// Simulates "after hydration in a browser set to `browserZone`": the
// client snapshot of useSyncExternalStore (renderToStaticMarkup would
// otherwise always take the server snapshot).
const browser = vi.hoisted(() => ({ zone: null as string | null }))
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useSyncExternalStore: (subscribe: () => () => void, getSnapshot: () => unknown, getServerSnapshot?: () => unknown) =>
      browser.zone ? getSnapshot() : (getServerSnapshot ?? getSnapshot)(),
  }
})
vi.mock('@/lib/datetime', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getBrowserTimeZone: () => browser.zone,
}))

vi.mock('next/navigation', () => ({ redirect: vi.fn(), useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { formatInstant, utcToZonedWallTime } from '@/lib/datetime'
import { createLiveSession } from '../actions/create-live-session'
import { createLiveSessionSchema } from './create-live-session'
import { LocalDateTime } from '@/components/ui/local-date-time'
import { UpcomingLiveSessionCard } from '../components/upcoming-live-session-card'
import { UpcomingSessionsCard } from '../components/upcoming-sessions-card'
import { SupplierLiveSessionRow } from '../components/supplier-live-session-row'
import { LiveViewerUnavailableState } from '../components/live-viewer-unavailable-state'

function form(fields: Record<string, string>) {
  const formData = new FormData()
  for (const [key, value] of Object.entries(fields)) formData.set(key, value)
  return formData
}

function mockSupplier() {
  const insert = vi.fn().mockResolvedValue({ error: null })
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) },
    from: vi.fn(() => ({ insert })),
  } as never)
  vi.mocked(getProfileById).mockResolvedValue({
    id: 'supplier-1',
    role: 'supplier',
    supplier_verification_status: 'Verified',
  } as never)
  return insert
}

const originalTz = process.env.TZ

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  browser.zone = null
})

afterEach(() => {
  vi.useRealTimers()
  process.env.TZ = originalTz
})

describe('1/7. scheduling stores the intended instant', () => {
  it('a supplier in Asia/Karachi choosing 19:05 stores 14:05 UTC and the zone', async () => {
    const insert = mockSupplier()

    await createLiveSession(
      null,
      form({ title: 'Denim', scheduled_start_at: '2026-10-20T19:05', scheduled_time_zone: KARACHI })
    )

    expect(insert).toHaveBeenCalledWith({
      supplier_id: 'supplier-1',
      title: 'Denim',
      scheduled_start_at: '2026-10-20T14:05:00.000Z',
      scheduled_time_zone: KARACHI,
    })
    // status takes its 'Scheduled' default: clients have no INSERT
    // privilege on status (a client-inserted 'Live' row is refused).
    expect(insert.mock.calls[0][0]).not.toHaveProperty('status')
  })

  it('stores the same instant whichever zone the server runs in', async () => {
    const stored: string[] = []
    for (const hostZone of ['UTC', KARACHI, 'America/Los_Angeles']) {
      process.env.TZ = hostZone
      const insert = mockSupplier()
      await createLiveSession(
        null,
        form({ title: 'Denim', scheduled_start_at: '2026-10-20T19:05', scheduled_time_zone: KARACHI })
      )
      stored.push(insert.mock.calls[0][0].scheduled_start_at)
    }
    expect(new Set(stored)).toEqual(new Set(['2026-10-20T14:05:00.000Z']))
  })
})

describe('9. invalid, ambiguous and nonexistent input', () => {
  function parse(scheduled_start_at: string, scheduled_time_zone: string | null = KARACHI) {
    return createLiveSessionSchema.safeParse({ title: 'Denim', scheduled_start_at, scheduled_time_zone })
  }
  const message = (result: ReturnType<typeof parse>) => (result.success ? null : result.error.issues[0]?.message)

  it('rejects malformed values', () => {
    for (const value of ['', 'tomorrow', '2026-02-30T10:00', '2026-10-20T25:00']) {
      expect(message(parse(value))).toBe('A valid scheduled start time is required.')
    }
  })

  it('rejects a missing or unknown time zone instead of guessing one', () => {
    expect(message(parse('2026-10-20T19:05', null))).toContain('time zone could not be detected')
    expect(message(parse('2026-10-20T19:05', ''))).toContain('time zone could not be detected')
    expect(message(parse('2026-10-20T19:05', '+05:00'))).toContain('time zone could not be detected')
  })

  it('rejects past times, judged as instants', () => {
    // 13:30 in Karachi is 08:30 UTC: before NOW (09:00 UTC).
    expect(message(parse('2026-10-14T13:30'))).toBe('Scheduled start time must be in the future.')
    expect(parse('2026-10-14T14:30').success).toBe(true)
  })

  it('rejects a time skipped by a DST jump', () => {
    expect(message(parse('2027-03-28T01:30', LONDON))).toContain('skipped by a daylight-saving clock change')
  })

  it('accepts a repeated time when clocks go back, as its first occurrence', () => {
    const result = parse('2026-10-25T01:30', LONDON)
    expect(result.success && result.data.scheduled_start_at.toISOString()).toBe('2026-10-25T00:30:00.000Z')
  })
})

describe('5/6. editing and rescheduling keep the scheduling zone', () => {
  const stored = { scheduled_start_at: '2026-10-20T14:05:00+00:00', scheduled_time_zone: KARACHI }

  it('pre-fills the original Karachi wall time even for a viewer in London', () => {
    browser.zone = LONDON
    expect(utcToZonedWallTime(stored.scheduled_start_at, stored.scheduled_time_zone)).toBe('2026-10-20T19:05')
  })

  it('an unchanged round trip keeps the stored instant', () => {
    const result = createLiveSessionSchema.safeParse({
      title: 'Denim',
      scheduled_start_at: utcToZonedWallTime(stored.scheduled_start_at, stored.scheduled_time_zone),
      scheduled_time_zone: stored.scheduled_time_zone,
    })
    expect(result.success && result.data.scheduled_start_at.toISOString()).toBe('2026-10-20T14:05:00.000Z')
  })

  it('a new local time converts to its own instant, across a DST change in the viewer zone', () => {
    const result = createLiveSessionSchema.safeParse({
      title: 'Denim',
      scheduled_start_at: '2026-10-27T21:00',
      scheduled_time_zone: KARACHI,
    })
    expect(result.success && result.data.scheduled_start_at.toISOString()).toBe('2026-10-27T16:00:00.000Z')
  })
})

describe('2/3/4. display in the viewer zone, consistently across views', () => {
  const instant = '2026-10-20T14:05:00+00:00'
  const session = {
    id: 's1',
    title: 'Denim',
    status: 'Scheduled' as const,
    scheduled_start_at: instant,
    started_at: null,
    created_at: '2026-10-14T08:00:00+00:00',
  }

  function renderAllViews() {
    return [
      renderToStaticMarkup(<UpcomingLiveSessionCard title="Denim" scheduledStartAt={instant} />),
      renderToStaticMarkup(<UpcomingSessionsCard sessions={[session]} />),
      renderToStaticMarkup(<SupplierLiveSessionRow session={session} />),
      renderToStaticMarkup(<LiveViewerUnavailableState reason="scheduled" scheduledStartAt={instant} />),
    ]
  }

  for (const zone of [KARACHI, LONDON, ROME]) {
    it(`every view shows the same local time in ${zone}`, () => {
      browser.zone = zone
      const expected = `Scheduled for <time dateTime="2026-10-20T14:05:00.000Z">${formatInstant(instant, zone)}</time>`
      for (const html of renderAllViews()) {
        expect(html).toContain(expected)
      }
    })
  }

  it('the three zones show 19:05, 15:05 and 16:05 for the same instant', () => {
    const options = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const
    const shown = [KARACHI, LONDON, ROME].map((zone) => {
      browser.zone = zone
      return renderToStaticMarkup(<LocalDateTime value={instant} options={options} />)
    })
    expect(shown).toEqual([
      expect.stringContaining('>19:05<'),
      expect.stringContaining('>15:05<'),
      expect.stringContaining('>16:05<'),
    ])
  })

  it('DST: London viewers see the hour move on 25 Oct, Karachi viewers do not', () => {
    const options = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const
    const render = (value: string, zone: string) => {
      browser.zone = zone
      return renderToStaticMarkup(<LocalDateTime value={value} options={options} />)
    }
    expect(render('2026-10-24T14:05:00Z', LONDON)).toContain('>15:05<')
    expect(render('2026-10-26T14:05:00Z', LONDON)).toContain('>14:05<')
    expect(render('2026-10-24T14:05:00Z', KARACHI)).toContain('>19:05<')
    expect(render('2026-10-26T14:05:00Z', KARACHI)).toContain('>19:05<')
  })

  it('before hydration the server shows UTC, labelled, never the host zone', () => {
    process.env.TZ = KARACHI
    browser.zone = null
    const html = renderToStaticMarkup(<UpcomingSessionsCard sessions={[session]} />)
    expect(html).toContain(`${formatInstant(instant, 'UTC')} UTC</time>`)
  })

  it('8. legacy rows (no scheduling zone) keep their stored instant', () => {
    browser.zone = ROME
    const legacy = { ...session, scheduled_start_at: '2026-09-01T10:00:00+00:00' }
    const html = renderToStaticMarkup(<SupplierLiveSessionRow session={legacy} />)
    expect(html).toContain(
      `<time dateTime="2026-09-01T10:00:00.000Z">${formatInstant(legacy.scheduled_start_at, ROME)}</time>`
    )
  })
})
