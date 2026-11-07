import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('../queries/get-owned-grading-job', () => ({ getOwnedGradingJob: vi.fn() }))
vi.mock('../queries/get-grading-job-result', () => ({ getGradingJobResult: vi.fn() }))
vi.mock('../realtime/broadcast-grading-result', () => ({ broadcastGradingResult: vi.fn() }))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import { cancelGradingJobCore } from '../server/cancel-grading-core'

const VERIFIED = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const OWNED_JOB = { id: 'job-1', status: 'Cancelled', presentation_id: 'pres-A', live_session_id: 'session-1' }
const CANCELLED_RESULT = { status: 'Cancelled' }
const ALREADY_FINISHED = {
  success: false,
  error: 'This grading job has already finished and can no longer be cancelled.',
  alreadyFinished: true,
}

// A grading_jobs store whose cancel and complete follow the real
// conditional UPDATEs: cancel_grading_job() (owner; Pending/Processing
// only) and processGradingJob()'s completion (status = 'Processing' only).
function store(status: string, owner = 'supplier-1') {
  const job = { status, owner }
  const rpc = vi.fn(async (_fn: string, _args: { p_grading_job_id: string }) => {
    if (job.owner !== authUid) return { data: null, error: { message: 'Grading job not found or not accessible.' } }
    if (job.status !== 'Pending' && job.status !== 'Processing') {
      return { data: null, error: { message: 'This grading job has already finished and can no longer be cancelled.' } }
    }
    job.status = 'Cancelled'
    return { data: [{ grading_job_id: 'job-1', status: 'Cancelled' }], error: null }
  })
  const complete = () => {
    if (job.status !== 'Processing') return false
    job.status = 'Completed'
    return true
  }
  let authUid = 'supplier-1'
  const client = { rpc, from: vi.fn(), auth: { getUser: vi.fn() } }
  return { job, client, complete, asUser: (uid: string) => (authUid = uid) }
}

const run = (client: unknown, userId = 'supplier-1') =>
  cancelGradingJobCore({ supabase: client as never, user: { id: userId } }, 'job-1')

beforeEach(() => {
  vi.mocked(getProfileById).mockReset().mockResolvedValue(VERIFIED as never)
  vi.mocked(getOwnedGradingJob).mockReset().mockResolvedValue(OWNED_JOB as never)
  vi.mocked(getGradingJobResult).mockReset().mockResolvedValue(CANCELLED_RESULT as never)
  vi.mocked(broadcastGradingResult).mockReset().mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('cancelGradingJobCore (shared core)', () => {
  it.each(['Pending', 'Processing'])('%s job: cancelled, and viewers get the Cancelled result for its presentation', async (status) => {
    const { job, client } = store(status)

    const result = await run(client)

    expect(result).toEqual({ success: true })
    expect(job.status).toBe('Cancelled')
    expect(client.rpc).toHaveBeenCalledWith('cancel_grading_job', { p_grading_job_id: 'job-1' })
    expect(broadcastGradingResult).toHaveBeenCalledWith('session-1', 'pres-A', 'job-1', CANCELLED_RESULT)
  })

  it('reads the job and result back through ctx.supabase', async () => {
    const { client } = store('Pending')

    await run(client)

    expect(getProfileById).toHaveBeenCalledWith(client, 'supplier-1')
    expect(getOwnedGradingJob).toHaveBeenCalledWith(client, 'job-1')
    expect(getGradingJobResult).toHaveBeenCalledWith(client, 'job-1')
  })

  it('job belonging to another supplier: the RPC refuses; generic error, nothing changed, no broadcast', async () => {
    const { job, client, asUser } = store('Pending', 'supplier-2')
    asUser('supplier-1')

    expect(await run(client)).toEqual({ success: false, error: 'Grading could not be cancelled. Please try again.' })
    expect(job.status).toBe('Pending')
    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })

  it.each(['Completed', 'Failed', 'Cancelled'])('%s job: already finished, never overwritten', async (status) => {
    const { job, client } = store(status)

    expect(await run(client)).toEqual(ALREADY_FINISHED)
    expect(job.status).toBe(status)
    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })

  it('completion lands first: the cancel is refused as already finished and the result stays Completed', async () => {
    const { job, client, complete } = store('Processing')

    expect(complete()).toBe(true)
    expect(await run(client)).toEqual(ALREADY_FINISHED)
    expect(job.status).toBe('Completed')
  })

  it('cancel lands first: the late completion matches nothing and the job stays Cancelled', async () => {
    const { job, client, complete } = store('Processing')

    expect(await run(client)).toEqual({ success: true })
    expect(complete()).toBe(false)
    expect(job.status).toBe('Cancelled')
  })

  it('database RPC failure: generic retryable error, no broadcast', async () => {
    const { client } = store('Pending')
    client.rpc.mockResolvedValue({ data: null, error: { message: 'connection reset' } })

    expect(await run(client)).toEqual({ success: false, error: 'Grading could not be cancelled. Please try again.' })
    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })

  it.each([
    ['no profile', null, 'No business profile found for this account.'],
    ['a reseller', { ...VERIFIED, role: 'reseller' }, 'Only suppliers can cancel grading.'],
    ['an unverified supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }, 'Your supplier account must be verified before cancelling grading.'],
  ])('%s: rejected before the RPC', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)
    const { client } = store('Pending')

    expect(await run(client)).toEqual({ success: false, error })
    expect(client.rpc).not.toHaveBeenCalled()
  })

  it('broadcast failure after a successful cancel: still success (logged)', async () => {
    vi.mocked(broadcastGradingResult).mockRejectedValue(new Error('realtime down'))

    expect(await run(store('Pending').client)).toEqual({ success: true })
    expect(console.error).toHaveBeenCalledWith('Failed to broadcast cancellation for grading job job-1:', expect.any(Error))
  })

  it('job or result unreadable after the cancel: still success, nothing broadcast', async () => {
    vi.mocked(getGradingJobResult).mockResolvedValue(null as never)

    expect(await run(store('Pending').client)).toEqual({ success: true })
    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })
})
