import type { Env } from './env'
import { MAX_COUNTS_PER_REQUEST, MAX_EVENT_BYTES, parseRoomEvent, SESSION_ID_PATTERN, type RoomCounts } from './protocol'

export { LiveRoom } from './room'

// Routes:
//   GET  /                         health check
//   GET  /rooms/:sessionId         viewer WebSocket (?observer=1: not counted)
//   POST /rooms/:sessionId/events  app → room, Bearer ROOM_PUBLISH_SECRET
//   GET  /rooms/:sessionId/count   viewer count, Bearer ROOM_PUBLISH_SECRET
//   POST /counts                   many rooms' counts at once (discovery
//                                  cards), Bearer ROOM_PUBLISH_SECRET,
//                                  body { sessionIds: string[] } (≤ 100)
//
// Only the app can write to a room or read its count; viewers can only
// listen. The session id must be a UUID, so no room is ever created for a
// made-up name.
const ROUTE = /^\/rooms\/([^/]+)(?:\/(events|count))?\/?$/

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/' && request.method === 'GET') {
      return new Response('vintai live rooms: ok', { headers: { 'content-type': 'text/plain' } })
    }

    if (url.pathname === '/counts') {
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
      if (!(await authorized(request, env))) return json({ error: 'unauthorized' }, 401)
      let body: unknown
      try {
        body = await request.json()
      } catch {
        return json({ error: 'invalid_json' }, 400)
      }
      const ids = (body as { sessionIds?: unknown })?.sessionIds
      if (
        !Array.isArray(ids) ||
        ids.length > MAX_COUNTS_PER_REQUEST ||
        !ids.every((id) => typeof id === 'string' && SESSION_ID_PATTERN.test(id))
      ) {
        return json({ error: 'invalid_session_ids' }, 400)
      }
      const unique = [...new Set(ids as string[])]
      const results = await Promise.all(
        unique.map(async (id) => [id, (await env.LIVE_ROOM.get(env.LIVE_ROOM.idFromName(id)).count()).viewerCount] as const)
      )
      return json({ counts: Object.fromEntries(results) } satisfies RoomCounts)
    }

    const match = ROUTE.exec(url.pathname)
    if (!match || !SESSION_ID_PATTERN.test(match[1])) {
      return json({ error: 'not_found' }, 404)
    }
    const [, sessionId, action] = match
    const room = env.LIVE_ROOM.get(env.LIVE_ROOM.idFromName(sessionId))

    if (!action) {
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return json({ error: 'websocket_required' }, 426)
      }
      if (!originAllowed(request.headers.get('Origin'), env.ALLOWED_ORIGINS)) {
        return json({ error: 'origin_not_allowed' }, 403)
      }
      return room.fetch(request)
    }

    if (!(await authorized(request, env))) {
      return json({ error: 'unauthorized' }, 401)
    }

    if (action === 'count') {
      if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405)
      return json(await room.count())
    }

    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
    const body = await request.text()
    if (new TextEncoder().encode(body).byteLength > MAX_EVENT_BYTES) {
      return json({ error: 'too_large' }, 413)
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(body)
    } catch {
      return json({ error: 'invalid_json' }, 400)
    }
    const event = parseRoomEvent(parsed)
    if (!event) return json({ error: 'invalid_event' }, 400)

    return json(await room.publish(event))
  },
} satisfies ExportedHandler<Env>

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

export function originAllowed(origin: string | null, allowed: string | undefined): boolean {
  const list = (allowed ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
  if (list.length === 0 || origin === null) return true
  return list.includes(origin)
}

// Constant-time comparison, so the secret can't be guessed by timing.
async function authorized(request: Request, env: Env): Promise<boolean> {
  const secret = env.ROOM_PUBLISH_SECRET
  if (!secret) return false
  const header = request.headers.get('Authorization') ?? ''
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
  const encoder = new TextEncoder()
  const a = encoder.encode(given)
  const b = encoder.encode(secret)
  if (a.byteLength !== b.byteLength) {
    crypto.subtle.timingSafeEqual(b, b)
    return false
  }
  return crypto.subtle.timingSafeEqual(a, b)
}
