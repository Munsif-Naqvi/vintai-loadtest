import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('../queries/get-owned-grading-job', () => ({ getOwnedGradingJob: vi.fn() }))
vi.mock('../queries/get-grading-job-media-count', () => ({ getGradingJobMediaCount: vi.fn() }))
vi.mock('../queries/get-grading-job-result', () => ({ getGradingJobResult: vi.fn() }))
vi.mock('../ai/process-grading-job', () => ({ processGradingJob: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobMediaCount } from '../queries/get-grading-job-media-count'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { processGradingJob } from '../ai/process-grading-job'
import { captureGradingJobMedia } from '../actions/capture-grading-job-media'

const VERIFIED_SUPPLIER_PROFILE = {
  id: 'user-1',
  role: 'supplier',
  supplier_verification_status: 'Verified',
}

const PENDING_JOB = { id: 'job-1', status: 'Pending' }

function makeFakeUserClient() {
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    rpc: vi.fn().mockResolvedValue({ error: null }),
  }
}

function makeFakeServiceClient() {
  return {
    storage: {
      from: () => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        remove: vi.fn().mockResolvedValue({ error: null }),
      }),
    },
  }
}

function makeFile() {
  return new File([new Uint8Array([1, 2, 3])], 'capture.jpg', { type: 'image/jpeg' })
}

function formDataWithFile() {
  const fd = new FormData()
  fd.set('file', makeFile())
  return fd
}

beforeEach(() => {
  vi.mocked(createClient).mockResolvedValue(makeFakeUserClient() as any)
  vi.mocked(createServiceRoleClient).mockReturnValue(makeFakeServiceClient() as any)
  vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER_PROFILE as any)
  vi.mocked(getOwnedGradingJob).mockResolvedValue(PENDING_JOB as any)
  vi.mocked(processGradingJob).mockReset()
  vi.mocked(getGradingJobResult).mockReset()
})

describe('captureGradingJobMedia — processing invocation wiring (5.4)', () => {
  it('does NOT invoke processGradingJob after the 1st capture', async () => {
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(0) // -> imageNumber 1

    const result = await captureGradingJobMedia('job-1', null, formDataWithFile())

    expect(processGradingJob).not.toHaveBeenCalled()
    expect(result).toMatchObject({ success: true, imageNumber: 1, complete: false })
    expect((result as any).grading).toBeUndefined()
  })

  it('does NOT invoke processGradingJob after the 2nd capture', async () => {
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(1) // -> imageNumber 2

    const result = await captureGradingJobMedia('job-1', null, formDataWithFile())

    expect(processGradingJob).not.toHaveBeenCalled()
    expect(result).toMatchObject({ success: true, imageNumber: 2, complete: false })
  })

  it('invokes processGradingJob exactly once, with only the gradingJobId, after the 3rd capture', async () => {
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2) // -> imageNumber 3
    vi.mocked(processGradingJob).mockResolvedValue({
      success: true,
      gradingJobId: 'job-1',
      verificationResult: 'Match',
    } as any)
    vi.mocked(getGradingJobResult).mockResolvedValue({
      status: 'Completed',
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'Clean.',
      defects_found: [],
      uncertainty_reason: null,
      verification_result: 'Match',
      verification_reason: 'Observed grade A matches the declared grade.',
      failure_reason: null,
    } as any)

    const result = await captureGradingJobMedia('job-1', null, formDataWithFile())

    expect(processGradingJob).toHaveBeenCalledTimes(1)
    // Security boundary: only the id crosses this call — no listing,
    // no presentation, no declared grade, no credentials.
    expect(processGradingJob).toHaveBeenCalledWith('job-1')

    expect(result).toMatchObject({
      success: true,
      imageNumber: 3,
      complete: true,
      grading: { status: 'Completed', verification_result: 'Match' },
    })
  })
})

describe('captureGradingJobMedia — result passthrough (not re-derived)', () => {
  it('surfaces a Failed grading result exactly as persisted, without altering capture success', async () => {
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2)
    vi.mocked(processGradingJob).mockResolvedValue({
      success: false,
      gradingJobId: 'job-1',
      reason: 'The vision model request failed.',
    } as any)
    vi.mocked(getGradingJobResult).mockResolvedValue({
      status: 'Failed',
      observed_grade: null,
      assessment_status: null,
      confidence: null,
      assessment: null,
      defects_found: null,
      uncertainty_reason: null,
      verification_result: null,
      verification_reason: null,
      failure_reason: 'The vision model request failed.',
    } as any)

    const result = await captureGradingJobMedia('job-1', null, formDataWithFile())

    // The 3rd image itself was still successfully captured — capture
    // success is independent of processing outcome.
    expect(result.success).toBe(true)
    expect((result as any).grading.status).toBe('Failed')
    expect((result as any).grading.failure_reason).toBe('The vision model request failed.')
    // Never invented as A/B — this is the "no fallback grade" rule.
    expect((result as any).grading.observed_grade).toBeNull()
  })

  it('surfaces an Uncertain result exactly as persisted', async () => {
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2)
    vi.mocked(processGradingJob).mockResolvedValue({
      success: true,
      gradingJobId: 'job-1',
      verificationResult: 'Uncertain',
    } as any)
    vi.mocked(getGradingJobResult).mockResolvedValue({
      status: 'Completed',
      observed_grade: null,
      assessment_status: 'uncertain',
      confidence: 0.3,
      assessment: null,
      defects_found: [],
      uncertainty_reason: 'Back of garment out of frame.',
      verification_result: 'Uncertain',
      verification_reason: 'Assessment was uncertain: Back of garment out of frame.',
      failure_reason: null,
    } as any)

    const result = await captureGradingJobMedia('job-1', null, formDataWithFile())

    expect((result as any).grading.verification_result).toBe('Uncertain')
    expect((result as any).grading.observed_grade).toBeNull()
  })

  it('does not break the capture success response if processGradingJob unexpectedly throws', async () => {
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2)
    vi.mocked(processGradingJob).mockRejectedValue(new Error('unexpected'))
    vi.mocked(getGradingJobResult).mockResolvedValue({
      status: 'Pending',
      observed_grade: null,
      assessment_status: null,
      confidence: null,
      assessment: null,
      defects_found: null,
      uncertainty_reason: null,
      verification_result: null,
      verification_reason: null,
      failure_reason: null,
    } as any)

    const result = await captureGradingJobMedia('job-1', null, formDataWithFile())

    // The try/catch guard in the action: capture itself still reports
    // success even though invoking the processor misbehaved.
    expect(result.success).toBe(true)
  })
})

describe('captureGradingJobMedia — security boundary', () => {
  it('the returned result never contains credential-shaped values', async () => {
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2)
    vi.mocked(processGradingJob).mockResolvedValue({ success: true, gradingJobId: 'job-1', verificationResult: 'Match' } as any)
    vi.mocked(getGradingJobResult).mockResolvedValue({
      status: 'Completed',
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'Fine.',
      defects_found: [],
      uncertainty_reason: null,
      verification_result: 'Match',
      verification_reason: 'Matches.',
      failure_reason: null,
    } as any)

    const result = await captureGradingJobMedia('job-1', null, formDataWithFile())
    const serialized = JSON.stringify(result)

    expect(serialized).not.toMatch(/sk-/) // OpenAI key shape
    expect(serialized.toLowerCase()).not.toContain('service_role')
    expect(serialized.toLowerCase()).not.toContain('api_key')
  })
})