// The live-room contract, shared by the Worker and the Next.js app.
// Plain TypeScript, no Workers or Next types, so both sides can import it.
//
// One room per live session (a Durable Object named by the session id).
// The app tells the room once when something happens; the room keeps the
// latest state and sends it to every connected viewer.
//
// The room does not interpret item, upcoming-list or grading contents: it
// stores and relays whatever JSON the app sends, so the watch page and the
// app agree on those shapes without the Worker changing.

export const ROOM_PROTOCOL_VERSION = 1

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

// ---------------------------------------------------------------- app → room
//
// POST /rooms/:sessionId/events
//   Authorization: Bearer <ROOM_PUBLISH_SECRET>
//   Content-Type: application/json
//   body: RoomEvent
//
// `at` is when the change happened in the database (an ISO timestamp, e.g.
// the presentation's started_at). Events can arrive out of order when two
// happen close together; the room keeps whichever is newest per field.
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
//
// GET /rooms/:sessionId (WebSocket). Add ?observer=1 for a connection that
// receives everything but is not counted as a viewer (the supplier's own
// screen).
//
// Viewers only listen. A viewer may send the text "ping" to keep the
// connection alive; the room answers "pong" without waking up. Anything
// else closes the connection.

export interface RoomState {
  presentation: Json
  upcoming: Json[]
  grading: Json
  ended: boolean
}

export type RoomMessage =
  // First message on every connection: everything needed to render.
  | { type: 'snapshot'; protocol: number; version: number; state: RoomState; viewerCount: number }
  // After every event: the whole state again (it is small), so a client
  // never has to patch or worry about a missed message.
  | { type: 'update'; version: number; state: RoomState; viewerCount: number }
  // Viewer count alone, at most once a minute and only when it changed.
  | { type: 'count'; viewerCount: number }

// GET /rooms/:sessionId/count → RoomCount (for server-side use by the app)
export interface RoomCount {
  viewerCount: number
  ended: boolean
}

// POST /counts { sessionIds } → RoomCounts: many rooms at once, for the
// discovery cards (server-side, cached by the app).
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

// Live session ids are Postgres UUIDs; anything else is rejected before a
// room is ever created for it.
export const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// Largest event body the room accepts. Item details plus an upcoming list
// are a few KB; this leaves ample room and stops abuse.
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
