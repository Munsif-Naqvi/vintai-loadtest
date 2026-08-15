import { describe, it, expect } from 'vitest'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'

function makeSupabase(row: unknown, error: unknown = null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: row, error }),
        }),
      }),
    }),
  }
}

describe('getOwnedGradingJob — presentation_id extraction (Milestone D addition)', () => {
  it('returns presentation_id alongside the existing fields', async () => {
    const supabase = makeSupabase({
      id: 'job-1',
      status: 'Pending',
      presentation_id: 'presentation-A',
      presentations: { live_session_id: 'session-1' },
    })

    const result = await getOwnedGradingJob(supabase as any, 'job-1')

    expect(result).toEqual({
      id: 'job-1',
      status: 'Pending',
      live_session_id: 'session-1',
      presentation_id: 'presentation-A',
    })
  })

  it('still returns null when the embedded presentation is missing (existing behavior, unchanged)', async () => {
    const supabase = makeSupabase({
      id: 'job-1',
      status: 'Pending',
      presentation_id: 'presentation-A',
      presentations: null,
    })

    const result = await getOwnedGradingJob(supabase as any, 'job-1')

    expect(result).toBeNull()
  })

  it('still returns null on a query error (existing behavior, unchanged)', async () => {
    const supabase = makeSupabase(null, { message: 'not found' })

    const result = await getOwnedGradingJob(supabase as any, 'job-1')

    expect(result).toBeNull()
  })
})