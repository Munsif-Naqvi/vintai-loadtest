import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/live-sessions/server/start-grading-core', () => ({ startGradingJobCore: vi.fn() }))
vi.mock('@/features/grading-jobs/server/cancel-grading-core', () => ({ cancelGradingJobCore: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { startGradingJobCore } from '../server/start-grading-core'
import { cancelGradingJobCore } from '../../grading-jobs/server/cancel-grading-core'
import { startLiveGradingJob } from '../actions/start-live-grading-job'
import { cancelGradingJob } from '../../grading-jobs/actions/cancel-grading-job'

// Both web Server Actions keep cookie auth, their signatures and result
// contracts, and delegate to the shared cores. Behaviour through the real
// cores is covered by start-live-grading-job*.test.ts and
// grading-jobs/validation/cancel-grading-job.test.ts.

function signedIn(user: object | null = { id: 'supplier-1' }) {
  const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) } }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(startGradingJobCore).mockReset()
  vi.mocked(cancelGradingJobCore).mockReset()
})

describe('startLiveGradingJob → startGradingJobCore', () => {
  it('passes the cookie client, the user and the session id; returns the core result unchanged', async () => {
    const supabase = signedIn()
    const coreResult = { success: true as const, gradingJobId: 'job-1', presentationId: 'pres-A' }
    vi.mocked(startGradingJobCore).mockResolvedValue(coreResult)

    const result = await startLiveGradingJob('session-1', null, new FormData())

    expect(startGradingJobCore).toHaveBeenCalledWith({ supabase, user: { id: 'supplier-1' } }, 'session-1')
    expect(result).toBe(coreResult)
  })

  it('signed out: the existing error, core never called', async () => {
    signedIn(null)

    expect(await startLiveGradingJob('session-1', null, new FormData())).toEqual({
      success: false,
      error: 'You must be signed in to run grading.',
    })
    expect(startGradingJobCore).not.toHaveBeenCalled()
  })
})

describe('cancelGradingJob → cancelGradingJobCore', () => {
  it('passes the cookie client, the user and the job id; returns the core result unchanged', async () => {
    const supabase = signedIn()
    const coreResult = {
      success: false as const,
      error: 'This grading job has already finished and can no longer be cancelled.',
      alreadyFinished: true as const,
    }
    vi.mocked(cancelGradingJobCore).mockResolvedValue(coreResult)

    const result = await cancelGradingJob('job-1')

    expect(cancelGradingJobCore).toHaveBeenCalledWith({ supabase, user: { id: 'supplier-1' } }, 'job-1')
    expect(result).toBe(coreResult)
  })

  it('signed out: the existing error, core never called', async () => {
    signedIn(null)

    expect(await cancelGradingJob('job-1')).toEqual({ success: false, error: 'You must be signed in to cancel grading.' })
    expect(cancelGradingJobCore).not.toHaveBeenCalled()
  })
})
