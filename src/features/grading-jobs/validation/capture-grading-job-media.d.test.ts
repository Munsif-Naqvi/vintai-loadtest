// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../../../lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('../../../features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('../queries/get-owned-grading-job', () => ({ getOwnedGradingJob: vi.fn() }))
vi.mock('../queries/get-grading-job-media-count', () => ({ getGradingJobMediaCount: vi.fn() }))
vi.mock('../queries/get-grading-job-result', () => ({ getGradingJobResult: vi.fn() }))
vi.mock('../ai/process-grading-job', () => ({ processGradingJob: vi.fn() }))
vi.mock('../realtime/broadcast-grading-result', () => ({ broadcastGradingResult: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobMediaCount } from '../queries/get-grading-job-media-count'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { processGradingJob } from '../ai/process-grading-job'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import { captureGradingJobMedia } from '../actions/capture-grading-job-media'

const VERIFIED_SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }

const OWNED_JOB = {
  id: 'job-1',
  status: 'Pending',
  live_session_id: 'session-1',
  presentation_id: 'presentation-A',
}

function makeSupabase() {
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) }
  const rpc = vi.fn().mockResolvedValue({ error: null })
  return { auth, rpc }
}

function makeServiceClient(uploadError: unknown = null) {
  return {
    storage: {
      from: () => ({
        upload: vi.fn().mockResolvedValue({ error: uploadError }),
        remove: vi.fn().mockResolvedValue({}),
      }),
    },
  }
}

function makeFormDataWithFile() {
  const file = new File(['fake-image-bytes'], 'capture.jpg', { type: 'image/jpeg' })
  const formData = new FormData()
  formData.set('file', file)
  return formData
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(getOwnedGradingJob).mockReset()
  vi.mocked(getGradingJobMediaCount).mockReset()
  vi.mocked(getGradingJobResult).mockReset()
  vi.mocked(processGradingJob).mockReset()
  vi.mocked(broadcastGradingResult).mockReset()
  vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)
})

describe('captureGradingJobMedia — Realtime broadcast wiring (Milestone D)', () => {
  it('does NOT broadcast on the 1st image (not complete)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getOwnedGradingJob).mockResolvedValue(OWNED_JOB as any)
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(0)
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await captureGradingJobMedia('job-1', null, makeFormDataWithFile())

    expect(result).toEqual({ success: true, imageNumber: 1, complete: false })
    expect(broadcastGradingResult).not.toHaveBeenCalled()
    expect(processGradingJob).not.toHaveBeenCalled()
  })

  it('does NOT broadcast on the 2nd image (not complete)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getOwnedGradingJob).mockResolvedValue(OWNED_JOB as any)
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(1)
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await captureGradingJobMedia('job-1', null, makeFormDataWithFile())

    expect(result).toEqual({ success: true, imageNumber: 2, complete: false })
    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })

  it('broadcasts on the 3rd image, using the job\'s OWN fixed presentation_id — not any re-derived "current active presentation" (Presentation-correctness regression test)', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getOwnedGradingJob).mockResolvedValue(OWNED_JOB as any)
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2)
    vi.mocked(processGradingJob).mockResolvedValue(undefined)
    const persistedResult = { status: 'Completed', observed_grade: 'A' }
    vi.mocked(getGradingJobResult).mockResolvedValue(persistedResult as any)
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await captureGradingJobMedia('job-1', null, makeFormDataWithFile())

    expect(processGradingJob).toHaveBeenCalledWith('job-1')
    expect(broadcastGradingResult).toHaveBeenCalledWith(
      'session-1',
      'presentation-A', // from OWNED_JOB.presentation_id — fixed at the job's own creation time, exactly what this test guards
      'job-1',
      persistedResult
    )
    expect(result).toEqual({
      success: true,
      imageNumber: 3,
      complete: true,
      grading: persistedResult,
    })
  })

  it('a broadcast failure does not affect the action\'s own success response', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getOwnedGradingJob).mockResolvedValue(OWNED_JOB as any)
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2)
    vi.mocked(processGradingJob).mockResolvedValue(undefined)
    const persistedResult = { status: 'Completed', observed_grade: 'B' }
    vi.mocked(getGradingJobResult).mockResolvedValue(persistedResult as any)
    vi.mocked(broadcastGradingResult).mockRejectedValue(new Error('realtime unreachable'))
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await captureGradingJobMedia('job-1', null, makeFormDataWithFile())

    expect(result).toEqual({
      success: true,
      imageNumber: 3,
      complete: true,
      grading: persistedResult,
    })
  })

  it('does not broadcast if no persisted result could be read back', async () => {
    vi.mocked(getProfileById).mockResolvedValue(VERIFIED_SUPPLIER as any)
    vi.mocked(getOwnedGradingJob).mockResolvedValue(OWNED_JOB as any)
    vi.mocked(getGradingJobMediaCount).mockResolvedValue(2)
    vi.mocked(processGradingJob).mockResolvedValue(undefined)
    vi.mocked(getGradingJobResult).mockResolvedValue(null)
    const supabase = makeSupabase()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await captureGradingJobMedia('job-1', null, makeFormDataWithFile())

    expect(broadcastGradingResult).not.toHaveBeenCalled()
  })
})