import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { POST } from '../../../app/api/live-sessions/[sessionId]/broadcast-heartbeat/route'

function client(rpcResult: { data: unknown; error: unknown }, user: object | null = { id: 'supplier-1' }) {
  return {
    // getClaims() is the route's sign-in check; getUser() must never be
    // needed (it would be a Supabase Auth call on every heartbeat).
    auth: {
      getClaims: vi.fn().mockResolvedValue(
        user ? { data: { claims: { sub: (user as { id: string }).id } }, error: null } : { data: null, error: null }
      ),
      getUser: vi.fn(),
    },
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

  it('checks the session locally (getClaims), never with a Supabase Auth call (getUser)', async () => {
    const c = client({ data: [{ broadcast_started_at: 'a', broadcast_last_seen_at: 'b', server_now: 'c' }], error: null })
    vi.mocked(createClient).mockResolvedValue(c as never)

    await call()

    expect(c.auth.getClaims).toHaveBeenCalledTimes(1)
    expect(c.auth.getUser).not.toHaveBeenCalled()
  })

  it('an invalid or expired session (getClaims error) is signed out', async () => {
    const c = client({ data: [], error: null })
    c.auth.getClaims.mockResolvedValue({ data: null, error: new Error('invalid JWT') })
    vi.mocked(createClient).mockResolvedValue(c as never)

    const response = await call()

    expect(response.status).toBe(401)
    expect(c.rpc).not.toHaveBeenCalled()
  })
})
