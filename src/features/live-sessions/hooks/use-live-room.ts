'use client'

import { useEffect, useState } from 'react'
import {
  CLOSE_ROOM_FULL,
  CLOSE_SESSION_ENDED,
  KEEPALIVE_PING,
  type RoomMessage,
  type RoomState,
} from '../../../../live-rooms/src/protocol'

// One WebSocket to the session's live room (live-rooms/). The room sends
// the whole current state on connect and after every event, and the
// viewer count, so the page never asks the app or the database for
// updates while watching.
//
// - observer: true for the supplier's own screen (not counted).
// - Reconnects with exponential backoff and random jitter, so when the room
//   restarts thousands of viewers don't all reconnect in the same instant;
//   a reconnect gets the current state in its first message.
// - "ping" every 30 s keeps idle connections open through proxies; the
//   room answers without waking up.
// - Stops for good when the session ends (close code 4000). A full room
//   (4001) is retried after a minute.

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

// Exported for tests: attempt 0 → ~1 s, doubling to a 30 s cap, ±50%.
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempt)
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
    let attempt = 0
    let stopped = false

    const url = `${roomUrl}/rooms/${encodeURIComponent(sessionId)}${observer ? '?observer=1' : ''}`

    const clearTimers = () => {
      if (keepAlive) clearInterval(keepAlive)
      keepAlive = null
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
        attempt = 0
        keepAlive = setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) socket.send(KEEPALIVE_PING)
        }, KEEPALIVE_MS)
      })

      socket.addEventListener('message', (event) => {
        const message = parseMessage(event.data)
        if (message) setView((current) => applyRoomMessage(current, message))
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
          retryTimer = setTimeout(open, reconnectDelay(0) + ROOM_FULL_RETRY_MS)
          return
        }
        scheduleReconnect(reconnectDelay(attempt++))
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
