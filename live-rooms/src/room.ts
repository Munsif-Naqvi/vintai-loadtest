import { DurableObject } from 'cloudflare:workers'
import type { Env } from './env'
import {
  CLOSE_ROOM_FULL,
  CLOSE_SESSION_ENDED,
  CLOSE_VIEWERS_ONLY_LISTEN,
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
  ROOM_PROTOCOL_VERSION,
  type PublishResult,
  type RoomCount,
  type RoomEvent,
  type RoomMessage,
  type RoomState,
} from './protocol'

// One LiveRoom per live session (named by the session id).
//
// Cost rule (design rule 2): the room only wakes when something happens.
// It uses the WebSocket Hibernation API, so open viewer connections cost
// nothing while the room sleeps; keep-alive pings are answered by the
// runtime without waking it; the viewer count is sent with events, and
// otherwise at most once a minute and only when it changed (one alarm).

// Viewer count sent on its own at most this often.
export const COUNT_INTERVAL_MS = 60_000
// How long an ended room keeps its last state (late viewers get "ended")
// before its storage is deleted.
export const ENDED_ROOM_RETENTION_MS = 60 * 60_000
export const DEFAULT_MAX_VIEWERS = 10_000

const VIEWER = 'viewer'
const OBSERVER = 'observer'

interface Stored {
  version: number
  state: RoomState
  // When each part last changed in the database (ms). An event older than
  // what the room has for that part is ignored, so late or reordered
  // deliveries can never roll the screen back.
  presentationAt: number | null
  upcomingAt: number | null
  gradingAt: number | null
  // Last count viewers were told, to send only real changes.
  lastSentCount: number
  // When an ended room's storage may be deleted.
  deleteAfter: number | null
}

const initial = (): Stored => ({
  version: 0,
  state: { presentation: null, upcoming: [], grading: null, ended: false },
  presentationAt: null,
  upcomingAt: null,
  gradingAt: null,
  lastSentCount: 0,
  deleteAfter: null,
})

const isNewer = (at: number, previous: number | null) => previous === null || at >= previous

export class LiveRoom extends DurableObject<Env> {
  // In-memory copy; rebuilt from storage after the room wakes.
  private stored: Stored | null = null

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Keep-alive without waking the room or counting as a message.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(KEEPALIVE_PING, KEEPALIVE_PONG))
  }

  // ------------------------------------------------------------ connections

  // Viewer WebSocket. The Worker has already checked the path and origin.
  async fetch(request: Request): Promise<Response> {
    const stored = await this.load()
    const observer = new URL(request.url).searchParams.get('observer') === '1'
    const pair = new WebSocketPair()
    const [client, server] = [pair[0], pair[1]]

    if (stored.state.ended) {
      // Accepted only to say so: the page shows "session ended".
      server.accept()
      server.send(this.snapshot(stored))
      server.close(CLOSE_SESSION_ENDED, 'session ended')
      return new Response(null, { status: 101, webSocket: client })
    }

    if (!observer && this.viewerCount() >= this.maxViewers()) {
      // Video still plays from Cloudflare Stream; only live updates are
      // unavailable to this viewer. The page can say so and retry later.
      server.accept()
      server.close(CLOSE_ROOM_FULL, 'room full')
      return new Response(null, { status: 101, webSocket: client })
    }

    this.ctx.acceptWebSocket(server, [observer ? OBSERVER : VIEWER])
    server.send(this.snapshot(stored))
    if (!observer) await this.countChanged()
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    // "ping" never reaches here (auto-response). Viewers only listen.
    if (message === KEEPALIVE_PING) {
      ws.send(KEEPALIVE_PONG)
      return
    }
    ws.close(CLOSE_VIEWERS_ONLY_LISTEN, 'viewers only listen')
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'closing')
    } catch {
      // already closed
    }
    if (this.isViewer(ws)) await this.countChanged()
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    if (this.isViewer(ws)) await this.countChanged()
  }

  // ------------------------------------------------------------ events (RPC)

  // Called by the Worker for POST /rooms/:id/events (already authenticated
  // and validated).
  async publish(event: RoomEvent): Promise<PublishResult> {
    const stored = await this.load()
    const applied = this.apply(stored, event)
    const viewerCount = this.viewerCount()

    if (!applied) {
      return { ok: true, version: stored.version, viewerCount, applied: false }
    }

    stored.version += 1
    stored.lastSentCount = viewerCount
    if (stored.state.ended) {
      stored.deleteAfter = Date.now() + ENDED_ROOM_RETENTION_MS
    }
    await this.save()

    this.broadcast({ type: 'update', version: stored.version, state: stored.state, viewerCount })

    if (stored.state.ended) {
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.close(CLOSE_SESSION_ENDED, 'session ended')
        } catch {
          // already closed
        }
      }
      await this.ctx.storage.setAlarm(stored.deleteAfter!)
    }

    return { ok: true, version: stored.version, viewerCount, applied: true }
  }

  async count(): Promise<RoomCount> {
    const stored = await this.load()
    return { viewerCount: this.viewerCount(), ended: stored.state.ended }
  }

  // ------------------------------------------------------------ alarm

  async alarm(): Promise<void> {
    const stored = await this.load()

    if (stored.state.ended) {
      if (stored.deleteAfter !== null && Date.now() >= stored.deleteAfter) {
        await this.ctx.storage.deleteAll()
        this.stored = null
      } else if (stored.deleteAfter !== null) {
        await this.ctx.storage.setAlarm(stored.deleteAfter)
      }
      return
    }

    const viewerCount = this.viewerCount()
    if (viewerCount !== stored.lastSentCount) {
      stored.lastSentCount = viewerCount
      await this.save()
      this.broadcast({ type: 'count', viewerCount })
    }
  }

  // ------------------------------------------------------------ internals

  private apply(stored: Stored, event: RoomEvent): boolean {
    if (stored.state.ended) return false
    const at = Date.parse(event.at)

    switch (event.type) {
      case 'presentation': {
        if (!isNewer(at, stored.presentationAt)) return false
        stored.state.presentation = event.presentation
        stored.presentationAt = at
        // A new item clears the previous item's grading.
        stored.state.grading = null
        stored.gradingAt = at
        if (event.upcoming !== undefined && isNewer(at, stored.upcomingAt)) {
          stored.state.upcoming = event.upcoming
          stored.upcomingAt = at
        }
        return true
      }
      case 'upcoming':
        if (!isNewer(at, stored.upcomingAt)) return false
        stored.state.upcoming = event.upcoming
        stored.upcomingAt = at
        return true
      case 'grading':
        if (!isNewer(at, stored.gradingAt)) return false
        stored.state.grading = event.grading
        stored.gradingAt = at
        return true
      case 'session_ended':
        stored.state.ended = true
        return true
    }
  }

  // At most one count message a minute: a change only arms the alarm if
  // none is pending; the alarm sends the count as it is then.
  private async countChanged(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + COUNT_INTERVAL_MS)
    }
  }

  private snapshot(stored: Stored): string {
    const message: RoomMessage = {
      type: 'snapshot',
      protocol: ROOM_PROTOCOL_VERSION,
      version: stored.version,
      state: stored.state,
      viewerCount: this.viewerCount(),
    }
    return JSON.stringify(message)
  }

  // Serialised once, sent to every connection (viewers and observers).
  private broadcast(message: RoomMessage): void {
    const text = JSON.stringify(message)
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text)
      } catch {
        // closing; its close handler updates the count
      }
    }
  }

  private viewerCount(): number {
    return this.ctx.getWebSockets(VIEWER).filter((ws) => ws.readyState === WebSocket.OPEN).length
  }

  private isViewer(ws: WebSocket): boolean {
    return this.ctx.getTags(ws).includes(VIEWER)
  }

  private maxViewers(): number {
    const configured = Number(this.env.MAX_VIEWERS_PER_ROOM)
    return Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_MAX_VIEWERS
  }

  private async load(): Promise<Stored> {
    this.stored ??= (await this.ctx.storage.get<Stored>('room')) ?? initial()
    return this.stored
  }

  private async save(): Promise<void> {
    await this.ctx.storage.put('room', this.stored!)
  }
}
