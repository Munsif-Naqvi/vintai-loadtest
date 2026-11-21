// The live-room contract, shared by the Worker and the Next.js app (plain
// TypeScript so both can import it). One Durable Object per live session:
// the app reports each change once, the room keeps the latest state and
// pushes it to viewers. The room relays item/upcoming/grading JSON without
// interpreting it, so those shapes can change without touching the Worker.

export const ROOM_PROTOCOL_VERSION = 1

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

// ---------------------------------------------------------------- app → room
// POST /rooms/:sessionId/events, Authorization: Bearer <ROOM_PUBLISH_SECRET>,
// JSON body: RoomEvent. `at` is the DB time of the change; events can
// arrive out of order, so the room keeps the newest per field.
export type RoomEvent =
  | {
      type: 'presentation'
      at: string
      // The item now being presented (listing details included), or null.
      presentation: Json
      // Optional: the upcoming list as it stands after this switch.
      upcoming?: Json[]
    }
  | { type: 'upcoming'; at: string; upcoming: Json[] }
  // Grading started, or its result. A new presentation clears it.
  | { type: 'grading'; at: string; grading: Json }
  // The session is over: viewers are told, then disconnected.
  | { type: 'session_ended'; at: string }

export type RoomEventType = RoomEvent['type']

export interface PublishResult {
  ok: true
  version: number
  viewerCount: number
  // False when the event was older than what the room already had.
  applied: boolean
}

// ---------------------------------------------------------------- room → viewer
// GET /rooms/:sessionId (WebSocket); ?observer=1 receives everything without
// counting as a viewer (the supplier's screen). Viewers only listen: "ping"
// gets "pong" without waking the room, anything else closes the connection.

export interface RoomState {
  presentation: Json
  upcoming: Json[]
  grading: Json
  ended: boolean
}

export type RoomMessage =
  // First message on every connection: everything needed to render.
  | { type: 'snapshot'; protocol: number; version: number; state: RoomState; viewerCount: number }
  // After every event: the whole (small) state, so a missed message never matters.
  | { type: 'update'; version: number; state: RoomState; viewerCount: number }
  // Viewer count alone, at most once a minute and only when it changed.
  | { type: 'count'; viewerCount: number }

// GET /rooms/:sessionId/count → RoomCount (for server-side use by the app)
export interface RoomCount {
  viewerCount: number
  ended: boolean
}

// POST /counts { sessionIds } → RoomCounts, for the discovery cards.
export const MAX_COUNTS_PER_REQUEST = 100
export interface RoomCounts {
  counts: Record<string, number>
}

// WebSocket close codes the room uses (4000–4999 are application codes).
export const CLOSE_SESSION_ENDED = 4000
export const CLOSE_ROOM_FULL = 4001
export const CLOSE_VIEWERS_ONLY_LISTEN = 4002

export const KEEPALIVE_PING = 'ping'
export const KEEPALIVE_PONG = 'pong'

// Session ids are UUIDs; anything else is rejected before a room exists.
export const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// Item details plus an upcoming list are a few KB; this caps abuse.
export const MAX_EVENT_BYTES = 64 * 1024

function isJson(value: unknown, depth = 0): value is Json {
  if (depth > 20) return false
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every((item) => isJson(item, depth + 1))
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).every((item) => isJson(item, depth + 1))
  }
  return false
}

const isTimestamp = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))

// Validates an event from the app; null when it is not a valid RoomEvent.
export function parseRoomEvent(value: unknown): RoomEvent | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const event = value as Record<string, unknown>
  if (!isTimestamp(event.at)) return null

  switch (event.type) {
    case 'presentation':
      if (!('presentation' in event) || !isJson(event.presentation)) return null
      if (event.upcoming !== undefined && !(Array.isArray(event.upcoming) && isJson(event.upcoming))) return null
      return {
        type: 'presentation',
        at: event.at,
        presentation: event.presentation,
        ...(event.upcoming !== undefined ? { upcoming: event.upcoming as Json[] } : {}),
      }
    case 'upcoming':
      if (!Array.isArray(event.upcoming) || !isJson(event.upcoming)) return null
      return { type: 'upcoming', at: event.at, upcoming: event.upcoming as Json[] }
    case 'grading':
      if (!('grading' in event) || !isJson(event.grading)) return null
      return { type: 'grading', at: event.at, grading: event.grading }
    case 'session_ended':
      return { type: 'session_ended', at: event.at }
    default:
      return null
  }
}
