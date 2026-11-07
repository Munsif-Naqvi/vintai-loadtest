import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/grading-jobs/server/capture-media-core', async (importOriginal) => ({
  // parseGradingImage stays real: it is the image rule the action applies first.
  parseGradingImage: (await importOriginal<typeof import('../server/capture-media-core')>()).parseGradingImage,
  captureGradingMediaCore: vi.fn(),
}))

import { createClient } from '../../../lib/supabase/server'
import { captureGradingMediaCore } from '../server/capture-media-core'
import { captureGradingJobMedia } from '../actions/capture-grading-job-media'

// The web Server Action keeps cookie auth, its signature and result
// contract, and delegates to the shared core without expectedImageNumber.
// Behaviour through the real core is covered by
// capture-grading-job-media.test.ts and capture-grading-job-media.d.test.ts.

function signedIn(user: object | null = { id: 'supplier-1' }) {
  const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) } }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

const formWith = (file: File | null) => {
  const fd = new FormData()
  if (file) fd.set('file', file)
  return fd
}

const jpeg = () => new File([new Uint8Array([1, 2, 3])], 'capture.jpg', { type: 'image/jpeg' })

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(captureGradingMediaCore).mockReset()
})

describe('captureGradingJobMedia → captureGradingMediaCore', () => {
  it('passes the cookie client, the user, the job id and the file (no expectedImageNumber); returns the core result unchanged', async () => {
    const supabase = signedIn()
    const coreResult = { success: true as const, imageNumber: 2, complete: false }
    vi.mocked(captureGradingMediaCore).mockResolvedValue(coreResult)
    const file = jpeg()

    const result = await captureGradingJobMedia('job-1', null, formWith(file))

    expect(captureGradingMediaCore).toHaveBeenCalledTimes(1)
    const [ctx, jobId, input] = vi.mocked(captureGradingMediaCore).mock.calls[0]
    expect(ctx).toEqual({ supabase, user: { id: 'supplier-1' } })
    expect(jobId).toBe('job-1')
    expect(input).toEqual({ file: expect.any(File) })
    expect('expectedImageNumber' in input).toBe(false)
    expect(result).toBe(coreResult)
  })

  it('a bad image is still reported before the sign-in check, as before', async () => {
    const gif = new File([new Uint8Array(3)], 'x.gif', { type: 'image/gif' })

    expect(await captureGradingJobMedia('job-1', null, formWith(gif))).toEqual({ success: false, error: 'Unsupported image format.' })
    expect(createClient).not.toHaveBeenCalled()
    expect(captureGradingMediaCore).not.toHaveBeenCalled()
  })

  it('signed out with a valid image: the existing error, core never called', async () => {
    signedIn(null)

    expect(await captureGradingJobMedia('job-1', null, formWith(jpeg()))).toEqual({
      success: false,
      error: 'You must be signed in to capture grading images.',
    })
    expect(captureGradingMediaCore).not.toHaveBeenCalled()
  })
})
