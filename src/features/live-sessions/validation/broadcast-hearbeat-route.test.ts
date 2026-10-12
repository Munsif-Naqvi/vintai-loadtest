import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { POST } from '../../../app/api/live-sessions/[sessionId]/broadcast-heartbeat/route'

function client(rpcResult: { data: unknown; error: unknown }, user: object | null = { id: 'supplier-1' }) {
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) },
    rpc: vi.fn().mockResolvedValue(rpcResult),
  }
}

const call = () => POST(new Request('http://x/api', { method: 'POST' }), { params: Promise.resolve({ sessionId: 'sess-1' }) })

beforeEach(() => vi.mocked(createClient).mockReset())

describe('POST /api/live-sessions/[sessionId]/broadcast-heartbeat', () => {
  it('records the heartbeat through record_broadcast_heartbeat and returns the server timing', async () => {
    const c = client({
      data: [{ broadcast_started_at: '2026-10-12T10:00:40Z', broadcast_last_seen_at: '2026-10-12T10:05:00Z', server_now: '2026-10-12T10:05:00Z' }],
      error: null,
    })
    vi.mocked(createClient).mockResolvedValue(c as never)

    const response = await call()

    expect(c.rpc).toHaveBeenCalledWith('record_broadcast_heartbeat', { p_live_session_id: 'sess-1' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      active: true,
      recorded: true,
      broadcastStartedAt: '2026-10-12T10:00:40Z',
      broadcastLastSeenAt: '2026-10-12T10:05:00Z',
      serverNow: '2026-10-12T10:05:00Z',
    })
  })

  it('8. refused heartbeat (session over, or past a deadline): active=false so the broadcaster stops, never resumes', async () => {
    vi.mocked(createClient).mockResolvedValue(client({ data: [], error: null }) as never)

    const response = await call()

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ active: false })
  })

  it('transient RPC error: still active, not recorded (the recovery window covers it)', async () => {
    vi.mocked(createClient).mockResolvedValue(client({ data: null, error: { message: 'timeout' } }) as never)

    const response = await call()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ active: true, recorded: false })
  })

  it('signed-out callers are rejected without touching the RPC', async () => {
    const c = client({ data: [], error: null }, null)
    vi.mocked(createClient).mockResolvedValue(c as never)

    const response = await call()

    expect(response.status).toBe(401)
    expect(c.rpc).not.toHaveBeenCalled()
  })
})
