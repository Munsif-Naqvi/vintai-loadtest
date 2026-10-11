import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('../queries/get-owned-grading-job', () => ({ getOwnedGradingJob: vi.fn() }))
vi.mock('../queries/get-grading-job-result', () => ({ getGradingJobResult: vi.fn() }))
vi.mock('../realtime/broadcast-grading-result', () => ({ broadcastGradingResult: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import { cancelGradingJob } from '../actions/cancel-grading-job'

const VERIFIED_SUPPLIER = { id: 'user-1', role: 'supplier', supplier_verification_status: 'Verified' }
const OWNED_JOB = { id: 'job-1', status: 'Cancelled', live_session_id: 'ls-1', presentation_id: 'pres-1' }
const CANCELLED_RESULT = { status: 'Cancelled', observed_grade: null }

function makeClient(rpcResult: { error: { message: string } | null } = { error: null }, user: object | null = { id: 'user-1' }) {
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) },
    rpc: vi.fn().mockResolvedValue(rpcResult),
  }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as never)
  vi.mocked(getOwnedGradingJob).mockResolvedValue(OWNED_JOB as never)
  vi.mocked(getGradingJobResult).mockResolvedValue(CANCELLED_RESULT as never)
  vi.mocked(broadcastGradingResult).mockReset()
})

describe('cancelGradingJob', () => {
  it('persists the cancellation through cancel_grading_job() and reports success', async () => {
    const client = makeClient()
    vi.mocked(createClient).mockResolvedValue(client as never)

    const result = await cancelGradingJob('job-1')

    expect(client.rpc).toHaveBeenCalledWith('cancel_grading_job', { p_grading_job_id: 'job-1' })
    expect(result).toEqual({ success: true })
  })

  it('broadcasts the persisted Cancelled result to the job’s live session and presentation', async () => {
    vi.mocked(createClient).mockResolvedValue(makeClient() as never)

    await cancelGradingJob('job-1')

    expect(broadcastGradingResult).toHaveBeenCalledWith('ls-1', 'pres-1', 'job-1', CANCELLED_RESULT)
  })

  it('still reports success if the viewer broadcast fails (cancellation is already persisted)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeClient() as never)
    vi.mocked(broadcastGradingResult).mockRejectedValueOnce(new Error('realtime down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await cancelGradingJob('job-1')).toEqual({ success: true })
  })

  it('reports alreadyFinished when the job completed/failed before the cancel landed', async () => {
    vi.mocked(createClient).mockResolvedValue(
      makeClient({ error: { message: 'This grading job has already finished and can no longer be cancelled.' } }) as never
    )

    const result = await cancelGradingJob('job-1')

    expect(result).toEqual({
      success: false,
      error: 'This grading job has already finished and can no longer be cancelled.',
      alreadyFinished: true,
    })
    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })

  it('reports a retryable failure for any other RPC error, never success', async () => {
    vi.mocked(createClient).mockResolvedValue(
      makeClient({ error: { message: 'Grading job not found or not accessible.' } }) as never
    )

    const result = await cancelGradingJob('job-1')

    expect(result).toEqual({ success: false, error: 'Grading could not be cancelled. Please try again.' })
    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })

  it.each([
    ['signed out', null, VERIFIED_SUPPLIER, /signed in/],
    ['a reseller', { id: 'user-1' }, { ...VERIFIED_SUPPLIER, role: 'reseller' }, /Only suppliers/],
    ['an unverified supplier', { id: 'user-1' }, { ...VERIFIED_SUPPLIER, supplier_verification_status: 'Pending' }, /verified/],
  ])('rejects %s without calling the RPC', async (_name, user, profile, message) => {
    const client = makeClient({ error: null }, user)
    vi.mocked(createClient).mockResolvedValue(client as never)
    vi.mocked(getProfileById).mockResolvedValue(profile as never)

    const result = await cancelGradingJob('job-1')

    expect(result.success).toBe(false)
    expect(!result.success && result.error).toMatch(message)
    expect(client.rpc).not.toHaveBeenCalled()
  })
})
