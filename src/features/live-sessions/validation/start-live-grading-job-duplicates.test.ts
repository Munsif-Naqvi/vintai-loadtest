import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/presentations/queries/get-presenting-context', () => ({ getActivePresentation: vi.fn() }))
// Viewers are told through the session's live room; safely() is the real
// one, so a room failure is still logged rather than thrown.
vi.mock('../realtime/live-room', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../realtime/live-room')>()),
  publishGradingToRoom: vi.fn(),
}))

import { createClient } from '../../../lib/supabase/server'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '../../../features/presentations/queries/get-presenting-context'
import { startLiveGradingJob } from '../actions/start-live-grading-job'

// Duplicate-job protection (2026-10-11): only Pending/Processing jobs
// block a new attempt; create_grading_job() is the authoritative check.

function makeSupabase(options: { existingActiveJobs?: { id: string }[]; rpcData?: unknown; rpcError?: unknown }) {
  const statusFilter = vi.fn()
  function selectChain(): object {
    return {
      eq: selectChain,
      in: (column: string, values: string[]) => {
        statusFilter(column, values)
        return selectChain()
      },
      limit: () => Promise.resolve({ data: options.existingActiveJobs ?? [] }),
    }
  }
  return {
    statusFilter,
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) },
    from: vi.fn(() => ({ select: selectChain })),
    rpc: vi.fn().mockResolvedValue({ data: options.rpcData ?? null, error: options.rpcError ?? null }),
  }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockResolvedValue({ id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' } as never)
  vi.mocked(getActivePresentation).mockResolvedValue({ id: 'pres-1', listing_id: 'listing-1' } as never)
})

describe('startLiveGradingJob — duplicate-job protection', () => {
  it('only treats Pending/Processing jobs as blocking (Cancelled/Completed/Failed do not)', async () => {
    const supabase = makeSupabase({ rpcData: [{ grading_job_id: 'job-2' }] })
    vi.mocked(createClient).mockResolvedValue(supabase as never)

    const result = await startLiveGradingJob('ls-1', null, new FormData())

    expect(supabase.statusFilter).toHaveBeenCalledWith('status', ['Pending', 'Processing'])
    expect(result).toEqual({ success: true, gradingJobId: 'job-2', presentationId: 'pres-1' })
  })

  it('rejects early when an active job already exists, without calling the RPC', async () => {
    const supabase = makeSupabase({ existingActiveJobs: [{ id: 'job-1' }] })
    vi.mocked(createClient).mockResolvedValue(supabase as never)

    const result = await startLiveGradingJob('ls-1', null, new FormData())

    expect(result).toEqual({ success: false, error: 'A grading inspection is already in progress for this item.' })
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('surfaces the RPC’s own duplicate rejection (a concurrent request won the race)', async () => {
    const supabase = makeSupabase({
      rpcError: { message: 'A grading inspection is already in progress for this item.' },
    })
    vi.mocked(createClient).mockResolvedValue(supabase as never)

    const result = await startLiveGradingJob('ls-1', null, new FormData())

    expect(result).toEqual({ success: false, error: 'A grading inspection is already in progress for this item.' })
  })

  it('keeps the generic message for every other RPC error (unchanged)', async () => {
    const supabase = makeSupabase({ rpcError: { message: 'This live session is not currently live.' } })
    vi.mocked(createClient).mockResolvedValue(supabase as never)

    const result = await startLiveGradingJob('ls-1', null, new FormData())

    expect(result.success).toBe(false)
    expect(!result.success && result.error).toMatch(/Grading could not be started/)
  })
})
