import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/live-sessions/server/end-live-session-core', () => ({ endLiveSessionCore: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '../../../lib/supabase/server'
import { endLiveSessionCore } from '../server/end-live-session-core'
import { endLiveSession } from '../actions/end-live-session'

// The web Server Action keeps cookie auth, its signature and cache
// revalidation, and delegates the end itself to the shared core.
// Behaviour through the real core is covered by end-live-session.test.ts
// and live-sessions-cloudflare.test.ts.

function signedIn(user: object | null = { id: 'supplier-1' }) {
  const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) } }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(endLiveSessionCore).mockReset()
  vi.mocked(revalidatePath).mockReset()
})

describe('endLiveSession → endLiveSessionCore', () => {
  it('passes the cookie client, the authenticated user and the session id; returns the core result unchanged', async () => {
    const supabase = signedIn({ id: 'supplier-1', email: 's@example.com' })
    const coreResult = { success: true as const, cloudflareCleanupWarning: 'may need manual cleanup' }
    vi.mocked(endLiveSessionCore).mockResolvedValue(coreResult)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(endLiveSessionCore).toHaveBeenCalledTimes(1)
    expect(endLiveSessionCore).toHaveBeenCalledWith({ supabase, user: { id: 'supplier-1', email: 's@example.com' } }, 'session-1')
    expect(result).toBe(coreResult)
  })

  it('success: revalidates the supplier sessions page', async () => {
    signedIn()
    vi.mocked(endLiveSessionCore).mockResolvedValue({ success: true })

    await endLiveSession('session-1', null, new FormData())

    expect(revalidatePath).toHaveBeenCalledWith('/supplier/live-sessions')
  })

  it('failure: returned unchanged, no revalidation', async () => {
    signedIn()
    const coreResult = { success: false as const, error: 'This live session could not be ended.' }
    vi.mocked(endLiveSessionCore).mockResolvedValue(coreResult)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(result).toBe(coreResult)
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('signed out: the existing error, and the core is never called', async () => {
    signedIn(null)

    const result = await endLiveSession('session-1', null, new FormData())

    expect(result).toEqual({ success: false, error: 'You must be signed in to end a live session.' })
    expect(endLiveSessionCore).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
