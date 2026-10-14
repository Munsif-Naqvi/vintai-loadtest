import { describe, it, expect, afterEach } from 'vitest'
import { formatInstant, isValidTimeZone, utcToZonedWallTime, zonedWallTimeToUtc } from './datetime'

// Fixed dates and explicit zones throughout; nothing here depends on the
// test machine's own zone. 2026 DST change in the UK and Italy: clocks go
// back at 01:00 UTC on Sunday 25 October 2026 and forward at 01:00 UTC on
// Sunday 28 March 2027. Pakistan has no DST (UTC+5 all year).

const KARACHI = 'Asia/Karachi'
const LONDON = 'Europe/London'
const ROME = 'Europe/Rome'
const TIME = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const
const DATE_TIME = { ...TIME, day: '2-digit', month: '2-digit', year: 'numeric' } as const

function utc(value: string, timeZone: string): string {
  const result = zonedWallTimeToUtc(value, timeZone)
  if (!result.ok) throw new Error(result.reason)
  return result.date.toISOString()
}

describe('zonedWallTimeToUtc', () => {
  it('reads a Karachi wall-clock time as the right instant', () => {
    expect(utc('2026-10-20T19:05', KARACHI)).toBe('2026-10-20T14:05:00.000Z')
  })

  it('uses the offset in force on that date (UK summer vs winter)', () => {
    expect(utc('2026-10-24T19:05', LONDON)).toBe('2026-10-24T18:05:00.000Z') // BST
    expect(utc('2026-10-26T19:05', LONDON)).toBe('2026-10-26T19:05:00.000Z') // GMT
    expect(utc('2026-10-24T19:05', ROME)).toBe('2026-10-24T17:05:00.000Z') // CEST
    expect(utc('2026-10-26T19:05', ROME)).toBe('2026-10-26T18:05:00.000Z') // CET
  })

  it('accepts seconds when present', () => {
    expect(utc('2026-10-20T19:05:30', KARACHI)).toBe('2026-10-20T14:05:30.000Z')
  })

  it('rejects a time skipped when clocks go forward', () => {
    expect(zonedWallTimeToUtc('2027-03-28T01:30', LONDON)).toEqual({ ok: false, reason: 'nonexistent' })
    expect(zonedWallTimeToUtc('2027-03-28T02:30', ROME)).toEqual({ ok: false, reason: 'nonexistent' })
  })

  it('resolves a repeated time when clocks go back to the earlier occurrence', () => {
    const london = zonedWallTimeToUtc('2026-10-25T01:30', LONDON)
    expect(london).toEqual({ ok: true, ambiguous: true, date: new Date('2026-10-25T00:30:00.000Z') })
    const rome = zonedWallTimeToUtc('2026-10-25T02:30', ROME)
    expect(rome).toEqual({ ok: true, ambiguous: true, date: new Date('2026-10-25T00:30:00.000Z') })
  })

  it('is not ambiguous either side of the repeated hour', () => {
    expect(zonedWallTimeToUtc('2026-10-25T00:59', LONDON)).toMatchObject({ ok: true, ambiguous: false })
    expect(zonedWallTimeToUtc('2026-10-25T02:00', LONDON)).toMatchObject({ ok: true, ambiguous: false })
  })

  it('rejects malformed or out-of-range input and unknown zones', () => {
    for (const value of ['', 'garbage', '2026-10-20', '2026-10-20 19:05', '2026-02-30T10:00', '2026-10-20T24:00', '2026-10-20T19:05Z']) {
      expect(zonedWallTimeToUtc(value, KARACHI)).toEqual({ ok: false, reason: 'invalid_input' })
    }
    expect(zonedWallTimeToUtc('2026-10-20T19:05', 'Mars/Phobos')).toEqual({ ok: false, reason: 'invalid_time_zone' })
    expect(zonedWallTimeToUtc('2026-10-20T19:05', '')).toEqual({ ok: false, reason: 'invalid_time_zone' })
  })
})

describe('the conversion does not depend on the host time zone', () => {
  const originalTz = process.env.TZ
  afterEach(() => {
    process.env.TZ = originalTz
  })

  it('gives the same instant whatever zone the server process runs in', () => {
    const results = ['UTC', KARACHI, LONDON, 'America/New_York'].map((tz) => {
      process.env.TZ = tz
      return utc('2026-10-20T19:05', KARACHI)
    })
    expect(new Set(results)).toEqual(new Set(['2026-10-20T14:05:00.000Z']))
  })

  it('(root cause) parsing the zone-less value with Date reads it in the host zone', () => {
    process.env.TZ = 'UTC'
    const onUtcHost = new Date('2026-10-20T19:05').toISOString()
    process.env.TZ = KARACHI
    const onKarachiHost = new Date('2026-10-20T19:05').toISOString()
    expect(onUtcHost).toBe('2026-10-20T19:05:00.000Z')
    expect(onKarachiHost).toBe('2026-10-20T14:05:00.000Z')
  })
})

describe('utcToZonedWallTime', () => {
  it('shows the stored instant as the wall time in the scheduling zone, from any viewer', () => {
    const stored = '2026-10-20T14:05:00+00:00'
    expect(utcToZonedWallTime(stored, KARACHI)).toBe('2026-10-20T19:05')
    expect(utcToZonedWallTime(stored, LONDON)).toBe('2026-10-20T15:05')
  })

  it('round-trips through zonedWallTimeToUtc without shifting', () => {
    for (const zone of [KARACHI, LONDON, ROME]) {
      for (const instant of ['2026-10-24T14:05:00.000Z', '2026-10-26T14:05:00.000Z', '2027-03-29T09:00:00.000Z']) {
        expect(utc(utcToZonedWallTime(instant, zone), zone)).toBe(instant)
      }
    }
  })
})

describe('formatInstant', () => {
  const instant = '2026-10-20T14:05:00+00:00' // 19:05 in Karachi

  it('shows one instant in each viewer zone', () => {
    expect(formatInstant(instant, KARACHI, DATE_TIME, 'en-GB')).toBe('20/10/2026, 19:05')
    expect(formatInstant(instant, LONDON, DATE_TIME, 'en-GB')).toBe('20/10/2026, 15:05')
    expect(formatInstant(instant, ROME, DATE_TIME, 'en-GB')).toBe('20/10/2026, 16:05')
  })

  it('follows DST in the viewer zone (same Karachi time either side of 25 Oct)', () => {
    const before = utc('2026-10-24T19:05', KARACHI)
    const after = utc('2026-10-26T19:05', KARACHI)
    expect([before, after].map((i) => formatInstant(i, KARACHI, TIME, 'en-GB'))).toEqual(['19:05', '19:05'])
    expect([before, after].map((i) => formatInstant(i, LONDON, TIME, 'en-GB'))).toEqual(['15:05', '14:05'])
    expect([before, after].map((i) => formatInstant(i, ROME, TIME, 'en-GB'))).toEqual(['16:05', '15:05'])
  })

  it('can change the calendar day for a far-away viewer', () => {
    expect(formatInstant('2026-10-20T20:30:00Z', KARACHI, DATE_TIME, 'en-GB')).toBe('21/10/2026, 01:30')
  })
})

describe('isValidTimeZone', () => {
  it('accepts IANA names and rejects anything else', () => {
    expect(isValidTimeZone(KARACHI)).toBe(true)
    expect(isValidTimeZone('UTC')).toBe(true)
    expect(isValidTimeZone('Not/AZone')).toBe(false)
    expect(isValidTimeZone('')).toBe(false)
    expect(isValidTimeZone('+05:00')).toBe(false)
    expect(isValidTimeZone('America/Argentina/Buenos_Aires')).toBe(true)
    expect(isValidTimeZone('Etc/GMT-5')).toBe(true)
  })
})
