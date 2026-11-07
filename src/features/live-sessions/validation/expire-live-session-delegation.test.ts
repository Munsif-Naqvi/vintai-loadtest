import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/live-sessions/server/expire-live-session-core', () => ({ expireLiveSessionCore: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '../../../lib/supabase/server'
import { expireLiveSessionCore } from '../server/expire-live-session-core'
import { expireLiveSessionIfDue } from '../actions/expire-live-session'

// The web Server Action keeps cookie auth, its signature and cache
// revalidation, and delegates the expiry itself to the shared core.
// Behaviour through the real core is covered by expire-live-session.test.ts.

function signedIn(user: object | null = { id: 'supplier-1' }) {
  const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) } }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(expireLiveSessionCore).mockReset()
  vi.mocked(revalidatePath).mockReset()
})

describe('expireLiveSessionIfDue → expireLiveSessionCore', () => {
  it('passes the cookie client and the session id; returns the core result unchanged', async () => {
    const supabase = signedIn()
    const coreResult = { expired: true }
    vi.mocked(expireLiveSessionCore).mockResolvedValue(coreResult)

    const result = await expireLiveSessionIfDue('session-1')

    expect(expireLiveSessionCore).toHaveBeenCalledTimes(1)
    expect(expireLiveSessionCore).toHaveBeenCalledWith({ supabase }, 'session-1')
    expect(result).toBe(coreResult)
  })

  it('expired: revalidates the sessions list and that session’s workspace', async () => {
    signedIn()
    vi.mocked(expireLiveSessionCore).mockResolvedValue({ expired: true })

    await expireLiveSessionIfDue('session-1')

    expect(revalidatePath).toHaveBeenCalledTimes(2)
    expect(revalidatePath).toHaveBeenCalledWith('/supplier/live-sessions')
    expect(revalidatePath).toHaveBeenCalledWith('/supplier/live-sessions/session-1/present')
  })

  it('not expired: { expired: false }, no revalidation', async () => {
    signedIn()
    vi.mocked(expireLiveSessionCore).mockResolvedValue({ expired: false })

    expect(await expireLiveSessionIfDue('session-1')).toEqual({ expired: false })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('any signed-in user may ask (no role check in the action either)', async () => {
    signedIn({ id: 'reseller-9' })
    vi.mocked(expireLiveSessionCore).mockResolvedValue({ expired: false })

    await expireLiveSessionIfDue('session-1')

    expect(expireLiveSessionCore).toHaveBeenCalledTimes(1)
  })

  it('signed out: { expired: false } and the core is never called', async () => {
    signedIn(null)

    expect(await expireLiveSessionIfDue('session-1')).toEqual({ expired: false })
    expect(expireLiveSessionCore).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
