// Time-zone handling for user-entered wall-clock times and displayed
// instants. Instants are always UTC (timestamptz in Postgres, ISO strings
// in transit); a wall-clock time only becomes an instant together with an
// IANA time zone. Built on Intl only: offsets are looked up per instant,
// never added or subtracted as fixed values, so daylight saving is handled
// by the platform's time-zone database.

// What <input type="datetime-local"> submits: no zone, no offset.
const WALL_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

// IANA names only ('Asia/Karachi', 'UTC', 'Etc/GMT-5'). Newer Intl also
// accepts raw offsets ('+05:00'); those carry no DST rules, so a time
// re-entered later in that "zone" could be off by an hour.
const IANA_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+)*$/

export function isValidTimeZone(timeZone: string): boolean {
  if (!IANA_NAME_PATTERN.test(timeZone)) {
    return false
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

// The current environment's IANA zone (e.g. 'Asia/Karachi'). Only
// meaningful in the browser: on the server it is the host's zone.
export function getBrowserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

interface WallTimeParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>()

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    partsFormatters.set(timeZone, formatter)
  }
  return formatter
}

function wallTimePartsAt(utcMs: number, timeZone: string): WallTimeParts {
  const values: Record<string, number> = {}
  for (const part of getPartsFormatter(timeZone).formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value)
    }
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  }
}

function partsToUtcMs(parts: WallTimeParts): number {
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
}

// The zone's offset from UTC at one specific instant.
function offsetMsAt(utcMs: number, timeZone: string): number {
  const wholeSecondMs = Math.floor(utcMs / 1000) * 1000
  return partsToUtcMs(wallTimePartsAt(wholeSecondMs, timeZone)) - wholeSecondMs
}

function parseWallTime(value: string): WallTimeParts | null {
  const match = WALL_TIME_PATTERN.exec(value)
  if (!match) {
    return null
  }
  const parts: WallTimeParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: match[6] ? Number(match[6]) : 0,
  }
  // Rejects out-of-range fields (2026-02-30, 25:00) that Date.UTC would
  // otherwise silently roll over.
  const check = new Date(partsToUtcMs(parts))
  if (
    check.getUTCFullYear() !== parts.year ||
    check.getUTCMonth() !== parts.month - 1 ||
    check.getUTCDate() !== parts.day ||
    check.getUTCHours() !== parts.hour ||
    check.getUTCMinutes() !== parts.minute ||
    check.getUTCSeconds() !== parts.second
  ) {
    return null
  }
  return parts
}

export type ZonedWallTimeResult =
  | { ok: true; date: Date; ambiguous: boolean }
  | { ok: false; reason: 'invalid_input' | 'invalid_time_zone' | 'nonexistent' }

const DAY_MS = 24 * 60 * 60 * 1000

// Converts a wall-clock time ('YYYY-MM-DDTHH:mm[:ss]') as read in
// `timeZone` to the UTC instant it names.
// - A time skipped by a daylight-saving jump (e.g. 01:30 on the morning
//   UK clocks go forward) is 'nonexistent' and rejected, not shifted.
// - A time that occurs twice when clocks go back resolves to the earlier
//   occurrence, flagged `ambiguous`.
export function zonedWallTimeToUtc(value: string, timeZone: string): ZonedWallTimeResult {
  if (!isValidTimeZone(timeZone)) {
    return { ok: false, reason: 'invalid_time_zone' }
  }
  const parts = parseWallTime(value)
  if (!parts) {
    return { ok: false, reason: 'invalid_input' }
  }

  const wallAsUtcMs = partsToUtcMs(parts)
  // The offsets a day either side cover both sides of any transition near
  // this time; each candidate is kept only if it reads back as the same
  // wall-clock time in the zone.
  const offsets = new Set([offsetMsAt(wallAsUtcMs - DAY_MS, timeZone), offsetMsAt(wallAsUtcMs + DAY_MS, timeZone)])
  const candidates = [...offsets]
    .map((offset) => wallAsUtcMs - offset)
    .filter((utcMs) => partsToUtcMs(wallTimePartsAt(utcMs, timeZone)) === wallAsUtcMs)
    .sort((a, b) => a - b)

  if (candidates.length === 0) {
    return { ok: false, reason: 'nonexistent' }
  }
  return { ok: true, date: new Date(candidates[0]), ambiguous: candidates.length > 1 }
}

// The inverse: an instant as a datetime-local value in `timeZone`, for
// pre-filling a date/time input with a stored instant.
export function utcToZonedWallTime(instant: Date | string, timeZone: string): string {
  const parts = wallTimePartsAt(new Date(instant).getTime(), timeZone)
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

// Formats an instant for display in an explicit zone. `locale` undefined
// means the environment's own locale, matching the project's existing
// toLocaleString() / toLocaleDateString() output.
export function formatInstant(
  instant: Date | string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {},
  locale?: string
): string {
  return new Date(instant).toLocaleString(locale, { ...options, timeZone })
}
