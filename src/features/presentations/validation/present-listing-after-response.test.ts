import { describe, it, expect, vi, beforeEach } from 'vitest'

// In a real request, the room is told after the supplier's response is
// sent (Next.js after()), with the time the switch was saved, so the
// supplier never waits for it and the room can still order events.
const m = vi.hoisted(() => ({ rpc: vi.fn(), publish: vi.fn(), scheduled: [] as Array<() => Promise<void>> }))
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => {
    m.scheduled.push(task)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/cache/public-cache', () => ({ PUBLIC_TAGS: { live: 'public:live' }, refreshPublicData: vi.fn(), publicSupabase: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({
  getProfileById: async () => ({ id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }),
}))
vi.mock('@/features/live-sessions/realtime/live-room', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/live-sessions/realtime/live-room')>()),
  publishPresentationToRoom: m.publish,
}))

import { presentListingCore } from '../server/present-listing-core'

const ctx = { supabase: { rpc: m.rpc } as never, user: { id: 'supplier-1' } }

beforeEach(() => {
  m.rpc.mockReset()
  m.publish.mockReset()
  m.scheduled.length = 0
})

describe('present → room, after the response', () => {
  it('answers the supplier before publishing; the publish carries the time the switch was saved', async () => {
    m.rpc.mockResolvedValue({ data: [{ presentation_id: 'pres-9', created: true }], error: null })
    const before = Date.now()

    expect(await presentListingCore(ctx, 'session-1', 'listing-1')).toEqual({ success: true, presentationId: 'pres-9' })
    expect(m.publish).not.toHaveBeenCalled()
    expect(m.scheduled).toHaveLength(1)

    await new Promise((resolve) => setTimeout(resolve, 20))
    await m.scheduled[0]()
    const [, , at] = m.publish.mock.calls[0]
    expect(Date.parse(at)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(at)).toBeLessThan(before + 20)
  })

  it('a room failure in the scheduled publish is caught, never thrown', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    m.rpc.mockResolvedValue({ data: [{ presentation_id: 'pres-9', created: true }], error: null })
    m.publish.mockRejectedValue(new Error('room unreachable'))

    await presentListingCore(ctx, 'session-1', 'listing-1')
    await expect(m.scheduled[0]()).resolves.toBeUndefined()
    error.mockRestore()
  })

  it('a refused switch schedules nothing', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'not live' } })

    expect(await presentListingCore(ctx, 'session-1', 'listing-1')).toMatchObject({ success: false })
    expect(m.scheduled).toHaveLength(0)
  })
})
