import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/live-sessions/server/record-heartbeat-core', () => ({ recordBroadcastHeartbeat: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { recordBroadcastHeartbeat } from '../server/record-heartbeat-core'
import { POST } from '../../../app/api/live-sessions/[sessionId]/broadcast-heartbeat/route'

// The web route keeps cookie auth and its response bodies, and delegates
// the heartbeat itself to the shared core. End-to-end behaviour (through
// the real core) is covered by broadcast-hearbeat-route.test.ts.

const call = () => POST(new Request('http://x/api', { method: 'POST' }), { params: Promise.resolve({ sessionId: 'sess-1' }) })

function signedIn(user: object | null = { id: 'supplier-1' }) {
  const supabase = {
    auth: {
      getClaims: vi.fn().mockResolvedValue(
          user ? { data: { claims: { sub: (user as { id: string }).id } }, error: null } : { data: null, error: null }
        ),
        getUser: vi.fn(),
    },
  }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(recordBroadcastHeartbeat).mockReset()
})

describe('broadcast-heartbeat route → recordBroadcastHeartbeat', () => {
  it('passes the cookie-authenticated client and the session id to the core', async () => {
    const supabase = signedIn()
    vi.mocked(recordBroadcastHeartbeat).mockResolvedValue({ status: 'inactive' })

    await call()

    expect(recordBroadcastHeartbeat).toHaveBeenCalledTimes(1)
    expect(recordBroadcastHeartbeat).toHaveBeenCalledWith({ supabase }, 'sess-1')
  })

  it('recorded → 200 with the unchanged web body', async () => {
    signedIn()
    vi.mocked(recordBroadcastHeartbeat).mockResolvedValue({
      status: 'recorded',
      broadcastStartedAt: 's',
      broadcastLastSeenAt: 'l',
      serverNow: 'n',
    })

    const response = await call()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      active: true,
      recorded: true,
      broadcastStartedAt: 's',
      broadcastLastSeenAt: 'l',
      serverNow: 'n',
    })
  })

  it('inactive → 409 { active: false }', async () => {
    signedIn()
    vi.mocked(recordBroadcastHeartbeat).mockResolvedValue({ status: 'inactive' })

    const response = await call()

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ active: false })
  })

  it('unavailable → 503 { active: true, recorded: false }', async () => {
    signedIn()
    vi.mocked(recordBroadcastHeartbeat).mockResolvedValue({ status: 'unavailable' })

    const response = await call()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ active: true, recorded: false })
  })

  it('signed out → 401 { active: false, error } and the core is never called', async () => {
    signedIn(null)

    const response = await call()

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ active: false, error: 'Not signed in.' })
    expect(recordBroadcastHeartbeat).not.toHaveBeenCalled()
  })
})
