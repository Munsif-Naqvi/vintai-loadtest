import { describe, it, expect, vi, beforeEach } from 'vitest'

process.env.OPENAI_API_KEY = 'test-key'

const mockCreate = vi.hoisted(() => vi.fn())

vi.mock('openai', () => ({
  default: class MockOpenAI {
    chat = { completions: { create: mockCreate } }
  },
}))

// The one grading job, as the database holds it.
const store = vi.hoisted(() => ({
  job: { id: 'job-1', status: 'Pending', presentation_id: 'pres-A' } as Record<string, unknown>,
  // Calls that reached the conditional Pending → Processing UPDATE.
  processingAttempts: 0,
}))

// A service-role client for processGradingJob() that applies its filters,
// so its conditional UPDATEs (.eq('status', ...)) behave like Postgres.
vi.mock('@/lib/supabase/service-role', () => ({
  createServiceRoleClient: () => {
    function query(table: string) {
      const filters: Array<[string, unknown]> = []
      let payload: Record<string, unknown> | null = null
      const matches = () => filters.every(([col, val]) => store.job[col] === val)
      const read = () => {
        if (table === 'grading_jobs') return { data: matches() ? { ...store.job } : null, error: matches() ? null : { code: 'PGRST116' } }
        if (table === 'presentations') return { data: { id: 'pres-A', listing_id: 'listing-1' }, error: null }
        if (table === 'listings') return { data: { id: 'listing-1', declared_grade: 'A' }, error: null }
        return {
          data: [1, 2, 3].map((n) => ({ image_number: n, storage_path: `job-1/${n}-x.jpg` })),
          error: null,
        }
      }
      const write = () => {
        if (payload?.status === 'Processing') store.processingAttempts += 1
        if (!matches()) return { data: [], error: null }
        Object.assign(store.job, payload)
        return { data: [{ id: store.job.id }], error: null }
      }
      const builder: Record<string, unknown> = {
        select: () => (payload ? Promise.resolve(write()) : builder),
        update: (p: Record<string, unknown>) => ((payload = p), builder),
        eq: (col: string, val: unknown) => (filters.push([col, val]), builder),
        order: () => builder,
        single: () => Promise.resolve(read()),
        then: (resolve: (v: unknown) => void) => resolve(payload ? write() : read()),
      }
      return builder
    }
    return {
      from: (table: string) => query(table),
      storage: { from: () => ({ createSignedUrl: async (p: string) => ({ data: { signedUrl: `https://signed/${p}` }, error: null }) }) },
    }
  },
}))

vi.mock('../queries/get-grading-job-result', () => ({
  getGradingJobResult: vi.fn(async () => ({
    status: store.job.status,
    observed_grade: store.job.observed_grade ?? null,
    verification_result: store.job.verification_result ?? null,
  })),
}))
vi.mock('../realtime/broadcast-grading-result', () => ({ broadcastGradingResult: vi.fn() }))

import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import { finishGradingJob } from '../server/finish-grading-core'

const VALID_RESPONSE = {
  choices: [
    {
      message: {
        content: JSON.stringify({
          observed_grade: 'A',
          assessment_status: 'assessable',
          confidence: 0.95,
          assessment: 'Clean, no visible defects.',
          defects_found: [],
          uncertainty_reason: null,
        }),
      },
    },
  ],
}

const JOB = { id: 'job-1', live_session_id: 'session-1', presentation_id: 'pres-A' }
const userClient = {} as never

beforeEach(() => {
  store.job = { id: 'job-1', status: 'Pending', presentation_id: 'pres-A' }
  store.processingAttempts = 0
  mockCreate.mockReset().mockResolvedValue(VALID_RESPONSE)
  vi.mocked(broadcastGradingResult).mockReset().mockResolvedValue(undefined)
})

describe('finishGradingJob (real processGradingJob)', () => {
  it('completes the job with the existing grading rules and notifies viewers for the job’s presentation', async () => {
    const grading = await finishGradingJob(userClient, JOB)

    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(store.job).toMatchObject({ status: 'Completed', observed_grade: 'A', verification_result: 'Match' })
    expect(grading).toEqual({ status: 'Completed', observed_grade: 'A', verification_result: 'Match' })
    expect(broadcastGradingResult).toHaveBeenCalledWith('session-1', 'pres-A', 'job-1', grading)
  })

  it('concurrent requests: only one wins Pending → Processing, so OpenAI is called once', async () => {
    const results = await Promise.all([finishGradingJob(userClient, JOB), finishGradingJob(userClient, JOB)])

    // Both raced to the conditional UPDATE; it, not an earlier read, decided.
    expect(store.processingAttempts).toBe(2)
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(store.job.status).toBe('Completed')
    results.forEach((r) => expect(r).toMatchObject({ status: expect.any(String) }))
  })

  it('a job no longer Pending is not processed again', async () => {
    store.job.status = 'Completed'

    await finishGradingJob(userClient, JOB)

    expect(mockCreate).not.toHaveBeenCalled()
    expect(store.job.status).toBe('Completed')
  })

  it('cancelled while the model runs: the late result is discarded and the job stays Cancelled', async () => {
    let releaseModel: (v: unknown) => void = () => {}
    mockCreate.mockImplementation(() => new Promise((resolve) => (releaseModel = resolve)))

    const running = finishGradingJob(userClient, JOB)
    await vi.waitFor(() => expect(mockCreate).toHaveBeenCalled())
    expect(store.job.status).toBe('Processing')

    // cancel_grading_job(): Pending/Processing → Cancelled.
    store.job.status = 'Cancelled'
    releaseModel(VALID_RESPONSE)
    const grading = await running

    expect(store.job.status).toBe('Cancelled')
    expect(store.job.observed_grade).toBeUndefined()
    expect(grading).toMatchObject({ status: 'Cancelled' })
  })

  it('cancelled while the model runs, then the model fails: the failure does not overwrite Cancelled', async () => {
    let failModel: (e: unknown) => void = () => {}
    mockCreate.mockImplementation(() => new Promise((_resolve, reject) => (failModel = reject)))

    const running = finishGradingJob(userClient, JOB)
    await vi.waitFor(() => expect(mockCreate).toHaveBeenCalled())
    store.job.status = 'Cancelled'
    failModel(new Error('openai down'))
    await running

    expect(store.job.status).toBe('Cancelled')
  })

  it('a broadcast failure is logged and does not change the result', async () => {
    vi.mocked(broadcastGradingResult).mockRejectedValue(new Error('realtime down'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await finishGradingJob(userClient, JOB)).toMatchObject({ status: 'Completed' })
    expect(error).toHaveBeenCalledWith('Failed to broadcast grading result for job job-1:', expect.any(Error))
  })
})
