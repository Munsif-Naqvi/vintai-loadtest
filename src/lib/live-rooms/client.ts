import {
  MAX_COUNTS_PER_REQUEST,
  type PublishResult,
  type RoomCount,
  type RoomCounts,
  type RoomEvent,
} from '../../../live-rooms/src/protocol'

// Server-side client for the live-rooms Worker (live-rooms/README.md): the
// app publishes each live-session event once, and the session's room sends
// it to every viewer.
//
// Configured by two server-only settings:
//   LIVE_ROOMS_URL             e.g. https://vintai-live-rooms-test.<subdomain>.workers.dev
//   LIVE_ROOMS_PUBLISH_SECRET  the Worker's ROOM_PUBLISH_SECRET
// Without them, publishing is switched off (returns null) and nothing else
// changes, so the app runs with or without rooms.
//
// Never throws: the database write that caused the event has already
// happened, and a room problem must never fail the supplier's action. A
// failed publish is retried once; if it still fails, viewers catch up on
// the next event or when they reconnect.

const ATTEMPTS = 2
const TIMEOUT_MS = 2000
const RETRY_DELAY_MS = 200

let warnedNotConfigured = false

export function liveRoomsConfig(): { url: string; secret: string } | null {
  const url = process.env.LIVE_ROOMS_URL?.trim().replace(/\/+$/, '')
  const secret = process.env.LIVE_ROOMS_PUBLISH_SECRET?.trim()
  return url && secret ? { url, secret } : null
}

// The address browsers open WebSockets to (wss://…), passed to the watch
// page and the supplier workspace; null when live rooms are off. The
// Worker's address isn't secret: every viewer connects to it.
export function liveRoomSocketUrl(): string | null {
  const config = liveRoomsConfig()
  return config ? config.url.replace(/^http/, 'ws') : null
}

export async function publishRoomEvent(sessionId: string, event: RoomEvent): Promise<PublishResult | null> {
  const config = liveRoomsConfig()
  if (!config) {
    if (!warnedNotConfigured) {
      warnedNotConfigured = true
      console.warn('Live rooms are not configured (LIVE_ROOMS_URL / LIVE_ROOMS_PUBLISH_SECRET): events are not published.')
    }
    return null
  }

  const body = JSON.stringify(event)
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch(`${config.url}/rooms/${encodeURIComponent(sessionId)}/events`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.secret}`, 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
      if (response.ok) {
        return (await response.json()) as PublishResult
      }
      // 4xx means the request itself is wrong (secret, event shape):
      // retrying the same request can't help.
      if (response.status < 500) {
        console.error(`Live room publish refused (${response.status}) for ${event.type} in session ${sessionId}.`)
        return null
      }
      console.error(`Live room publish failed (${response.status}) for ${event.type} in session ${sessionId}, attempt ${attempt}.`)
    } catch (error) {
      console.error(`Live room publish errored for ${event.type} in session ${sessionId}, attempt ${attempt}:`, error)
    }
    if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
  }
  return null
}

// Server-side reads (the supplier dashboard, discovery cards). Never
// throw: a count is a display extra, so a failure is null and the badge
// is simply not shown.

async function readFromRooms<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const config = liveRoomsConfig()
  if (!config) return null
  try {
    const response = await fetch(`${config.url}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${config.secret}`, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!response.ok) {
      console.error(`Live rooms read ${path} failed (${response.status}).`)
      return null
    }
    return (await response.json()) as T
  } catch (error) {
    console.error(`Live rooms read ${path} errored:`, error)
    return null
  }
}

export async function getRoomViewerCount(sessionId: string): Promise<number | null> {
  const result = await readFromRooms<RoomCount>(`/rooms/${encodeURIComponent(sessionId)}/count`)
  return result ? result.viewerCount : null
}

// Many sessions at once (in batches of 100); null if live rooms are off or
// any batch failed.
export async function getRoomViewerCounts(sessionIds: string[]): Promise<Record<string, number> | null> {
  const unique = [...new Set(sessionIds)]
  if (unique.length === 0) return {}
  const batches: string[][] = []
  for (let i = 0; i < unique.length; i += MAX_COUNTS_PER_REQUEST) batches.push(unique.slice(i, i + MAX_COUNTS_PER_REQUEST))
  const results = await Promise.all(
    batches.map((ids) => readFromRooms<RoomCounts>('/counts', { method: 'POST', body: JSON.stringify({ sessionIds: ids }) }))
  )
  if (results.some((result) => result === null)) return null
  return Object.assign({}, ...results.map((result) => result!.counts))
}
