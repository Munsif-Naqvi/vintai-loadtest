import { describe, it, expect, vi } from 'vitest'
import { getPublicLiveSessions } from '../queries/get-public-live-sessions'
import { gradingStartedBroadcastPayloadSchema } from '../../../features/grading-jobs/validation/grading-started-broadcast'

describe('getPublicLiveSessions', () => {
  it('queries status = Live only (narrower than what RLS permits, an application-level choice not a security one)', async () => {
    const orderSpy = vi.fn().mockResolvedValue({ data: [], error: null })
    const eqSpy = vi.fn().mockReturnValue({ order: orderSpy })
    const selectSpy = vi.fn().mockReturnValue({ eq: eqSpy })
    const supabase = { from: vi.fn().mockReturnValue({ select: selectSpy }) } as any

    await getPublicLiveSessions(supabase)

    expect(eqSpy).toHaveBeenCalledWith('status', 'Live')
  })

  it('returns an empty array (not a throw) on a query error', async () => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => Promise.resolve({ data: null, error: { message: 'boom' } }),
          }),
        }),
      }),
    } as any

    const result = await getPublicLiveSessions(supabase)

    expect(result).toEqual([])
  })
})

describe('gradingStartedBroadcastPayloadSchema', () => {
  it('accepts a genuine payload', () => {
    const result = gradingStartedBroadcastPayloadSchema.safeParse({
      presentationId: 'presentation-A',
    })
    expect(result.success).toBe(true)
  })

  it('rejects a payload missing presentationId', () => {
    const result = gradingStartedBroadcastPayloadSchema.safeParse({})
    expect(result.success).toBe(false)
  })

  it('rejects a garbage payload shape', () => {
    const result = gradingStartedBroadcastPayloadSchema.safeParse({ foo: 'bar' })
    expect(result.success).toBe(false)
  })
})