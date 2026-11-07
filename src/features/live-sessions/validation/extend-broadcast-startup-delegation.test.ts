import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/live-sessions/server/extend-startup-core', () => ({ extendStartup: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { extendStartup } from '../server/extend-startup-core'
import { extendBroadcastStartup } from '../actions/extend-broadcast-startup'

// The web Server Action keeps cookie auth and its result contract, and
// delegates the extension to the shared core. Behaviour through the real
// core is covered by extend-broadcast-startup.test.ts.

function signedIn(user: object | null = { id: 'u1' }) {
  const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) } }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(extendStartup).mockReset()
})

describe('extendBroadcastStartup → extendStartup', () => {
  it('passes the cookie client, the authenticated user and the session id, and returns the core result unchanged', async () => {
    const supabase = signedIn({ id: 'u1', email: 'a@example.com' })
    const coreResult = {
      success: false as const,
      reason: 'already_extended' as const,
      error: 'The extension has already been used for this session.',
      state: { status: 'Live' as const, startedAt: 'a', broadcastStartedAt: null, startupExtendedAt: 'b', serverNow: 'c' },
    }
    vi.mocked(extendStartup).mockResolvedValue(coreResult)

    const result = await extendBroadcastStartup('s1')

    expect(extendStartup).toHaveBeenCalledTimes(1)
    expect(extendStartup).toHaveBeenCalledWith({ supabase, user: { id: 'u1', email: 'a@example.com' } }, 's1')
    expect(result).toBe(coreResult)
  })

  it('signed out: the existing unauthorized result, and the core is never called', async () => {
    signedIn(null)

    const result = await extendBroadcastStartup('s1')

    expect(result).toEqual({
      success: false,
      reason: 'unauthorized',
      error: 'You must be signed in to extend the startup window.',
      state: null,
    })
    expect(extendStartup).not.toHaveBeenCalled()
  })
})
