import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn(), publish: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/cache/public-cache', () => ({ PUBLIC_TAGS: { live: 'public:live' }, refreshPublicData: vi.fn(), liveSessionTag: (id: string) => `public:live-session:${id}` }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({
  getProfileById: async () => ({ id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'supplier-1' } } }) },
    rpc: m.rpc,
  }),
}))
vi.mock('@/features/live-sessions/realtime/live-room', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/live-sessions/realtime/live-room')>()),
  publishPresentationToRoom: m.publish,
}))

import { presentListing } from '../actions/present-listing'
// The action delegates to presentListingCore; this exercises both.

const run = () => presentListing('session-1', 'listing-1', null, new FormData())

beforeEach(() => {
  m.rpc.mockReset()
  m.publish.mockReset()
})

describe('presentListing → the session\'s live room', () => {
  it('after the switch is saved, the room gets the new presentation once', async () => {
    m.rpc.mockResolvedValue({ data: [{ presentation_id: 'pres-9', created: true }], error: null })

    expect(await run()).toEqual({ success: true })
    expect(m.publish).toHaveBeenCalledTimes(1)
    expect(m.publish).toHaveBeenCalledWith('session-1', { presentationId: 'pres-9', listingId: 'listing-1' }, expect.any(String))
  })

  it('a refused switch publishes nothing', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'not live' } })

    expect(await run()).toMatchObject({ success: false })
    expect(m.publish).not.toHaveBeenCalled()
  })

  it('a room failure never fails the switch the supplier made', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    m.rpc.mockResolvedValue({ data: [{ presentation_id: 'pres-9', created: true }], error: null })
    m.publish.mockRejectedValue(new Error('room unreachable'))

    expect(await run()).toEqual({ success: true })
    error.mockRestore()
  })
})
