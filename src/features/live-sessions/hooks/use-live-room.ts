'use client'

import { useEffect, useState } from 'react'
import {
  CLOSE_ROOM_FULL,
  CLOSE_SESSION_ENDED,
  KEEPALIVE_PING,
  type RoomMessage,
  type RoomState,
} from '../../../../live-rooms/src/protocol'

// One WebSocket to the session's live room, which sends the full state on
// connect and after every event, so the page never polls while watching.
// - observer: the supplier's own screen (not counted).
// - Reconnects are spread so a restarted room (e.g. on deploy) never gets
//   all its viewers back at once; see reconnectDelay. The first message
//   after reconnecting has the current state.
// - "ping" every 30 s keeps idle connections open through proxies.
// - Stops when the session ends (4000); a full room (4001) retries in a minute.

export type LiveRoomStatus = 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'full' | 'off'

export interface LiveRoomView {
  status: LiveRoomStatus
  // null until the first message arrives.
  state: RoomState | null
  // Version of `state`: 0 means the room has had no event yet.
  version: number
  viewerCount: number | null
}

const KEEPALIVE_MS = 30_000
const RETRY_BASE_MS = 1_000
const RETRY_MAX_MS = 30_000
const ROOM_FULL_RETRY_MS = 60_000
// Only after this long up does the backoff reset.
export const STABLE_CONNECTION_MS = 60_000
// Max reconnects per second one room should take after a restart.
export const RECONNECTS_PER_SECOND = 500

// First retry: uniform within a window sized to RECONNECTS_PER_SECOND
// (1–30 s; 400 viewers → 0–1 s, 10,000 → 0–20 s). Then doubling from 2 s
// to 30 s, ±50%. loadtest/scenarios/live.mjs mirrors this.
export function reconnectDelay(attempt: number, roomSize = 0, random: () => number = Math.random): number {
  const spread = Math.min(RETRY_MAX_MS, Math.max(RETRY_BASE_MS, (roomSize / RECONNECTS_PER_SECOND) * 1000))
  if (attempt === 0) return Math.round(random() * spread)
  const base = Math.min(RETRY_MAX_MS, Math.max(spread, RETRY_BASE_MS * 2 ** attempt))
  return Math.round(base * (0.5 + random()))
}

// Exported for tests: applies one message to the view.
export function applyRoomMessage(view: LiveRoomView, message: RoomMessage): LiveRoomView {
  switch (message.type) {
    case 'snapshot':
    case 'update':
      return {
        status: message.state.ended ? 'ended' : 'connected',
        state: message.state,
        version: message.version,
        viewerCount: message.viewerCount,
      }
    case 'count':
      return { ...view, viewerCount: message.viewerCount }
    default:
      return view
  }
}

function parseMessage(data: unknown): RoomMessage | null {
  if (typeof data !== 'string' || !data.startsWith('{')) return null
  try {
    const message = JSON.parse(data) as RoomMessage
    if (message.type === 'count' && typeof message.viewerCount === 'number') return message
    if ((message.type === 'snapshot' || message.type === 'update') && message.state && typeof message.version === 'number') {
      return message
    }
  } catch {
    // ignored: not a room message
  }
  return null
}

export function useLiveRoom(
  roomUrl: string | null,
  sessionId: string,
  options: { observer?: boolean } = {}
): LiveRoomView {
  const observer = options.observer ?? false
  const [view, setView] = useState<LiveRoomView>({
    status: roomUrl ? 'connecting' : 'off',
    state: null,
    version: 0,
    viewerCount: null,
  })

  useEffect(() => {
    if (!roomUrl) return

    let socket: WebSocket | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let keepAlive: ReturnType<typeof setInterval> | null = null
    let stableTimer: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    // The room's size as last reported, to spread a reconnect.
    let roomSize = 0
    let stopped = false

    const url = `${roomUrl}/rooms/${encodeURIComponent(sessionId)}${observer ? '?observer=1' : ''}`

    const clearTimers = () => {
      if (keepAlive) clearInterval(keepAlive)
      if (stableTimer) clearTimeout(stableTimer)
      keepAlive = null
      stableTimer = null
    }

    const scheduleReconnect = (delay: number) => {
      if (stopped) return
      setView((current) => ({ ...current, status: 'reconnecting' }))
      retryTimer = setTimeout(open, delay)
    }

    function open() {
      if (stopped) return
      socket = new WebSocket(url)

      socket.addEventListener('open', () => {
        // Delayed reset: if the room drops everyone again, they back off further.
        stableTimer = setTimeout(() => (attempt = 0), STABLE_CONNECTION_MS)
        keepAlive = setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) socket.send(KEEPALIVE_PING)
        }, KEEPALIVE_MS)
      })

      socket.addEventListener('message', (event) => {
        const message = parseMessage(event.data)
        if (!message) return
        roomSize = message.viewerCount
        setView((current) => applyRoomMessage(current, message))
      })

      socket.addEventListener('close', (event) => {
        clearTimers()
        socket = null
        if (stopped) return
        if (event.code === CLOSE_SESSION_ENDED) {
          stopped = true
          setView((current) => ({ ...current, status: 'ended' }))
          return
        }
        if (event.code === CLOSE_ROOM_FULL) {
          setView((current) => ({ ...current, status: 'full' }))
          retryTimer = setTimeout(open, reconnectDelay(0, roomSize) + ROOM_FULL_RETRY_MS)
          return
        }
        scheduleReconnect(reconnectDelay(attempt++, roomSize))
      })
    }

    open()

    return () => {
      stopped = true
      clearTimers()
      if (retryTimer) clearTimeout(retryTimer)
      socket?.close(1000, 'left the page')
    }
  }, [roomUrl, sessionId, observer])

  return view
}
