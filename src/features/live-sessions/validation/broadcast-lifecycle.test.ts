import { describe, it, expect } from 'vitest'
import {
  BROADCAST_HEARTBEAT_INTERVAL_MS,
  BROADCAST_MAX_DURATION_MS,
  BROADCAST_RECOVERY_WINDOW_MS,
  BROADCAST_STALE_AFTER_MS,
  BROADCAST_STARTUP_EXTENSION_MS,
  BROADCAST_STARTUP_WINDOW_MS,
  deriveBuyerAvailability,
  deriveExpiryReason,
  getBroadcastDeadlines,
  type BroadcastTiming,
} from '../broadcast-lifecycle'

// Fixed clock: every assertion is at an exact boundary, no real timers.
const T0 = Date.parse('2026-10-12T10:00:00.000Z')
const at = (offsetMs: number) => new Date(T0 + offsetMs).toISOString()
const SEC = 1000
const MIN = 60 * SEC

function live(overrides: Partial<BroadcastTiming> = {}): BroadcastTiming {
  return {
    status: 'Live',
    started_at: at(0),
    broadcast_started_at: null,
    broadcast_last_seen_at: null,
    startup_extended_at: null,
    ...overrides,
  }
}

describe('intervals match the database migration', () => {
  it('180 s startup (+120 s once), 60 min broadcast, 15 s heartbeat, 90 s recovery', () => {
    expect(BROADCAST_STARTUP_WINDOW_MS).toBe(180 * SEC)
    expect(BROADCAST_STARTUP_EXTENSION_MS).toBe(120 * SEC)
    expect(BROADCAST_MAX_DURATION_MS).toBe(60 * MIN)
    expect(BROADCAST_HEARTBEAT_INTERVAL_MS).toBe(15 * SEC)
    expect(BROADCAST_RECOVERY_WINDOW_MS).toBe(90 * SEC)
  })

  it('heartbeat + recovery = the 105 s the database allows since the last heartbeat (20261118120000)', () => {
    expect(BROADCAST_HEARTBEAT_INTERVAL_MS + BROADCAST_RECOVERY_WINDOW_MS).toBe(105 * SEC)
  })

  it('buyers see "Reconnecting" after 25 s without a heartbeat: one missed at 15 s, not three (45 s)', () => {
    expect(BROADCAST_STALE_AFTER_MS).toBe(25 * SEC)
    expect(BROADCAST_STALE_AFTER_MS).toBeGreaterThan(BROADCAST_HEARTBEAT_INTERVAL_MS)
  })
})

describe('getBroadcastDeadlines', () => {
  it('1. activation without a broadcast: only the 180-second startup deadline', () => {
    expect(getBroadcastDeadlines(live())).toEqual({ startupDeadline: T0 + 180 * SEC, broadcastDeadline: null, recoveryDeadline: null })
  })

  it('3. the extension adds exactly 120 s to the startup deadline (5 minutes in total)', () => {
    expect(getBroadcastDeadlines(live({ startup_extended_at: at(155 * SEC) })).startupDeadline).toBe(T0 + 300 * SEC)
  })

  it('10. extension has no effect once broadcasting: 60 minutes from the broadcast start', () => {
    const d = getBroadcastDeadlines(
      live({ startup_extended_at: at(170 * SEC), broadcast_started_at: at(260 * SEC), broadcast_last_seen_at: at(260 * SEC) })
    )
    expect(d.startupDeadline).toBeNull()
    expect(d.broadcastDeadline).toBe(T0 + 260 * SEC + 60 * MIN)
  })

  it('2. once broadcasting: no startup deadline; 60 minutes from the broadcast start', () => {
    const d = getBroadcastDeadlines(live({ broadcast_started_at: at(40 * SEC), broadcast_last_seen_at: at(40 * SEC) }))
    expect(d.startupDeadline).toBeNull()
    expect(d.broadcastDeadline).toBe(T0 + 40 * SEC + 60 * MIN)
  })

  it('7. reconnection moves only the recovery deadline; the 60-minute deadline stays put', () => {
    const before = getBroadcastDeadlines(live({ broadcast_started_at: at(40 * SEC), broadcast_last_seen_at: at(10 * MIN) }))
    const after = getBroadcastDeadlines(live({ broadcast_started_at: at(40 * SEC), broadcast_last_seen_at: at(11 * MIN) }))
    expect(after.broadcastDeadline).toBe(before.broadcastDeadline)
    expect((after.recoveryDeadline as number) - (before.recoveryDeadline as number)).toBe(MIN)
  })

  it('6. recovery window: 90 s counted from the first missed heartbeat', () => {
    const d = getBroadcastDeadlines(live({ broadcast_started_at: at(0), broadcast_last_seen_at: at(5 * MIN) }))
    expect(d.recoveryDeadline).toBe(T0 + 5 * MIN + 15 * SEC + 90 * SEC)
  })
})

describe('deriveBuyerAvailability (10. buyers never see a non-broadcasting session as Live)', () => {
  it('activated, not yet broadcasting: starting_soon until 180 s, then unavailable', () => {
    expect(deriveBuyerAvailability(live(), T0 + 179 * SEC)).toBe('starting_soon')
    expect(deriveBuyerAvailability(live(), T0 + 180 * SEC)).toBe('unavailable')
  })

  it('11. extended startup: starting_soon until 300 s, then unavailable — never LIVE', () => {
    const t = live({ startup_extended_at: at(160 * SEC) })
    expect(deriveBuyerAvailability(t, T0 + 299 * SEC)).toBe('starting_soon')
    expect(deriveBuyerAvailability(t, T0 + 300 * SEC)).toBe('unavailable')
  })

  it('broadcasting with a fresh heartbeat: live', () => {
    const t = live({ broadcast_started_at: at(30 * SEC), broadcast_last_seen_at: at(10 * MIN) })
    expect(deriveBuyerAvailability(t, T0 + 10 * MIN + BROADCAST_STALE_AFTER_MS)).toBe('live')
  })

  it('heartbeats stopped: reconnecting inside the window, unavailable after it', () => {
    const t = live({ broadcast_started_at: at(30 * SEC), broadcast_last_seen_at: at(10 * MIN) })
    expect(deriveBuyerAvailability(t, T0 + 10 * MIN + BROADCAST_STALE_AFTER_MS + 1)).toBe('reconnecting')
    expect(deriveBuyerAvailability(t, T0 + 10 * MIN + 104 * SEC)).toBe('reconnecting')
    expect(deriveBuyerAvailability(t, T0 + 10 * MIN + 105 * SEC)).toBe('unavailable')
  })

  it('past 60 minutes of broadcasting: unavailable even with a fresh heartbeat', () => {
    const t = live({ broadcast_started_at: at(0), broadcast_last_seen_at: at(60 * MIN) })
    expect(deriveBuyerAvailability(t, T0 + 60 * MIN)).toBe('unavailable')
  })

  it.each(['Scheduled', 'Ended', 'Expired'] as const)('%s sessions are never available', (status) => {
    expect(deriveBuyerAvailability(live({ status, broadcast_started_at: at(0), broadcast_last_seen_at: at(0) }), T0)).toBe('unavailable')
  })

  it('a Live row with no activation time is never shown', () => {
    expect(deriveBuyerAvailability(live({ started_at: null }), T0)).toBe('unavailable')
  })
})

describe('deriveExpiryReason (supplier message after the session closes)', () => {
  it('startup timeout: activated, never broadcast', () => {
    expect(deriveExpiryReason({ ...live({ status: 'Expired' }), ended_at: at(180 * SEC) })).toBe('startup_timeout')
    expect(deriveExpiryReason({ ...live({ status: 'Expired', startup_extended_at: at(170 * SEC) }), ended_at: at(300 * SEC) })).toBe('startup_timeout')
  })

  it('maximum duration: 60 minutes after the broadcast started', () => {
    expect(
      deriveExpiryReason({ ...live({ status: 'Expired', broadcast_started_at: at(20 * SEC), broadcast_last_seen_at: at(60 * MIN) }), ended_at: at(20 * SEC + 60 * MIN) })
    ).toBe('max_duration')
  })

  it('connection lost: broadcast started, ended before 60 minutes', () => {
    expect(
      deriveExpiryReason({ ...live({ status: 'Expired', broadcast_started_at: at(20 * SEC), broadcast_last_seen_at: at(30 * MIN) }), ended_at: at(31 * MIN + 35 * SEC) })
    ).toBe('connection_lost')
  })

  it('11. Scheduled session that lapsed its 12-hour window', () => {
    expect(deriveExpiryReason({ ...live({ status: 'Expired', started_at: null }), ended_at: null })).toBe('not_started')
  })

  it('sessions expired under the old rule (60 min from activation, no broadcast tracking)', () => {
    expect(deriveExpiryReason({ ...live({ status: 'Expired' }), ended_at: at(60 * MIN) })).toBe('max_duration')
  })
})
