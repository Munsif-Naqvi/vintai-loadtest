import { describe, it, expect, vi, beforeEach } from 'vitest'

// In a real request, the room is told alongside the supplier's response,
// not before it: the publish starts at once, the response doesn't wait for
// it, and after() keeps the server alive until it's done. It carries the
// time the switch was saved, so the room can still order events.
const m = vi.hoisted(() => ({ rpc: vi.fn(), publish: vi.fn(), scheduled: [] as Array<() => Promise<void>> }))
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => {
    m.scheduled.push(task)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/cache/public-cache', () => ({ PUBLIC_TAGS: { live: 'public:live' }, refreshPublicData: vi.fn(), publicSupabase: vi.fn(), liveSessionTag: (id: string) => `public:live-session:${id}` }))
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
  it('starts the publish at once but answers without waiting for it; after() holds it; it carries the saved time', async () => {
    m.rpc.mockResolvedValue({ data: [{ presentation_id: 'pres-9', created: true }], error: null })
    let finish!: () => void
    m.publish.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)))
    const before = Date.now()

    // The publish never finishes here, yet the supplier gets their answer.
    expect(await presentListingCore(ctx, 'session-1', 'listing-1')).toEqual({ success: true, presentationId: 'pres-9' })
    expect(m.publish).toHaveBeenCalledTimes(1)
    expect(m.scheduled).toHaveLength(1)

    const [, , at] = m.publish.mock.calls[0]
    expect(Date.parse(at)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(at)).toBeLessThanOrEqual(Date.now())

    // after() is handed the in-flight publish, so the server waits for it.
    let held = false
    const holding = m.scheduled[0]().then(() => (held = true))
    await Promise.resolve()
    expect(held).toBe(false)
    finish()
    await holding
    expect(held).toBe(true)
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
