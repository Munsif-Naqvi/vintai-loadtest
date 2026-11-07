import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/bearer', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/supabase/bearer')>()
  return { getBearerContext: vi.fn(real.getBearerContext) }
})
vi.mock('@/features/live-sessions/server/start-grading-core', () => ({ startGradingJobCore: vi.fn() }))
vi.mock('@/features/grading-jobs/server/cancel-grading-core', () => ({ cancelGradingJobCore: vi.fn() }))
// The upload core defaults to the REAL implementation, so image validation
// (type, size) is the M1.9 schema, not a route copy. Tests that need a
// specific outcome override it per call.
vi.mock('@/features/grading-jobs/server/capture-media-core', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/features/grading-jobs/server/capture-media-core')>()
  return { ...real, captureGradingMediaCore: vi.fn(real.captureGradingMediaCore) }
})

import { getBearerContext } from '../../../lib/supabase/bearer'
import { startGradingJobCore } from '../../live-sessions/server/start-grading-core'
import { cancelGradingJobCore } from '../server/cancel-grading-core'
import { captureGradingMediaCore } from '../server/capture-media-core'
import { POST as createJob } from '../../../app/api/mobile/live-sessions/[sessionId]/grading-jobs/route'
import { POST as uploadMedia } from '../../../app/api/mobile/grading-jobs/[jobId]/media/route'
import { POST as cancelJob } from '../../../app/api/mobile/grading-jobs/[jobId]/cancel/route'

const SESSION_ID = '11111111-1111-4111-8111-111111111111'
const JOB_ID = '22222222-2222-4222-8222-222222222222'
const CTX = { supabase: { marker: 'bearer-client' }, user: { id: 'supplier-1' } }

const GRADING = {
  status: 'Completed' as const,
  observed_grade: 'A' as const,
  assessment_status: 'assessable' as const,
  confidence: 0.9,
  assessment: 'Clean.',
  defects_found: [],
  uncertainty_reason: null,
  verification_result: 'Match' as const,
  verification_reason: 'Observed grade A matches the declared grade.',
  failure_reason: null,
}

const authHeader = (auth: string) => (auth ? { authorization: auth } : {})
const post = (auth = 'Bearer token-1') => new Request('http://x/api/mobile', { method: 'POST', headers: authHeader(auth) })
const multipart = (fields: Record<string, string | File>, auth = 'Bearer token-1') => {
  const form = new FormData()
  Object.entries(fields).forEach(([k, v]) => form.set(k, v))
  return new Request('http://x/api/mobile', { method: 'POST', headers: authHeader(auth), body: form })
}
const jpeg = (bytes = 3) => new File([new Uint8Array(bytes)], 'frame.jpg', { type: 'image/jpeg' })
const sessionParams = (sessionId = SESSION_ID) => ({ params: Promise.resolve({ sessionId }) })
const jobParams = (jobId = JOB_ID) => ({ params: Promise.resolve({ jobId }) })

function signedIn() {
  vi.mocked(getBearerContext).mockResolvedValueOnce({ ok: true, ctx: CTX } as never)
}

async function expectError(response: Response, status: number, code: string, message?: string) {
  expect(response.status).toBe(status)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  const body = await response.json()
  expect(body.error).toEqual({ code, message: message ?? expect.any(String) })
  return body
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('mobile grading routes: authentication and path ids', () => {
  it.each([
    ['POST /live-sessions/:id/grading-jobs', () => createJob(post(''), sessionParams()), vi.mocked(startGradingJobCore)],
    ['POST /grading-jobs/:id/media', () => uploadMedia(multipart({ file: jpeg() }, ''), jobParams()), vi.mocked(captureGradingMediaCore)],
    ['POST /grading-jobs/:id/cancel', () => cancelJob(post(''), jobParams()), vi.mocked(cancelGradingJobCore)],
  ])('%s: 401 without a Bearer token, core not called', async (_name, call, core) => {
    const response = await call()

    await expectError(response, 401, 'unauthenticated')
    expect(core).not.toHaveBeenCalled()
  })

  it.each([
    ['POST /live-sessions/:id/grading-jobs', () => createJob(post(), sessionParams('nope')), 'Invalid sessionId.', vi.mocked(startGradingJobCore)],
    ['POST /grading-jobs/:id/media', () => uploadMedia(multipart({ file: jpeg() }), jobParams('nope')), 'Invalid jobId.', vi.mocked(captureGradingMediaCore)],
    ['POST /grading-jobs/:id/cancel', () => cancelJob(post(), jobParams('nope')), 'Invalid jobId.', vi.mocked(cancelGradingJobCore)],
  ])('%s: 400 for a malformed id, core not called', async (_name, call, message, core) => {
    signedIn()

    await expectError(await call(), 400, 'invalid', message)
    expect(core).not.toHaveBeenCalled()
  })
})

describe('POST /api/mobile/live-sessions/:id/grading-jobs', () => {
  it('201 with the job and presentation ids; the core gets the Bearer context and the session id', async () => {
    signedIn()
    vi.mocked(startGradingJobCore).mockResolvedValue({ success: true, gradingJobId: JOB_ID, presentationId: 'pres-A' })

    const response = await createJob(post(), sessionParams())

    expect(response.status).toBe(201)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ gradingJobId: JOB_ID, presentationId: 'pres-A' })
    expect(startGradingJobCore).toHaveBeenCalledWith(CTX, SESSION_ID)
  })

  it.each([
    ['Only suppliers can run grading.', 403, 'forbidden'],
    ['Your supplier account must be verified before running grading.', 403, 'forbidden'],
    ['No listing is currently being presented.', 409, 'conflict'],
    ['A grading inspection is already in progress for this item.', 409, 'conflict'],
    ['Grading could not be started. The session may not be live, or no listing is currently being presented.', 409, 'conflict'],
    ['Grading could not be started.', 500, 'internal'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(startGradingJobCore).mockResolvedValue({ success: false, error: message })

    await expectError(await createJob(post(), sessionParams()), status, code, message)
  })
})

describe('POST /api/mobile/grading-jobs/:id/media', () => {
  it('an image recorded: 200 with imageNumber and complete; the core gets the file and the expected number', async () => {
    signedIn()
    vi.mocked(captureGradingMediaCore).mockResolvedValueOnce({ success: true, imageNumber: 2, complete: false })

    const response = await uploadMedia(multipart({ file: jpeg(), expectedImageNumber: '2' }), jobParams())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ imageNumber: 2, complete: false })
    const [ctx, jobId, input] = vi.mocked(captureGradingMediaCore).mock.calls[0]
    expect(ctx).toBe(CTX)
    expect(jobId).toBe(JOB_ID)
    expect(input.file).toBeInstanceOf(File)
    expect(input.expectedImageNumber).toBe(2)
  })

  it('no expectedImageNumber field: passed as undefined (server picks the next number)', async () => {
    signedIn()
    vi.mocked(captureGradingMediaCore).mockResolvedValueOnce({ success: true, imageNumber: 1, complete: false })

    await uploadMedia(multipart({ file: jpeg() }), jobParams())

    expect(vi.mocked(captureGradingMediaCore).mock.calls[0][2].expectedImageNumber).toBeUndefined()
  })

  it('3rd image: 200 with the allowlisted grading result', async () => {
    signedIn()
    vi.mocked(captureGradingMediaCore).mockResolvedValueOnce({
      success: true,
      imageNumber: 3,
      complete: true,
      grading: { ...GRADING, raw_ai_response: { secret: true }, model: 'gpt-4o' } as never,
    })

    const body = await (await uploadMedia(multipart({ file: jpeg(), expectedImageNumber: '3' }), jobParams())).json()

    expect(body).toEqual({ imageNumber: 3, complete: true, grading: GRADING })
  })

  it('already recorded (retry after a lost response): 200 with alreadyRecorded', async () => {
    signedIn()
    vi.mocked(captureGradingMediaCore).mockResolvedValueOnce({ success: true, imageNumber: 1, complete: false, alreadyRecorded: true })

    expect(await (await uploadMedia(multipart({ file: jpeg(), expectedImageNumber: '1' }), jobParams())).json()).toEqual({
      imageNumber: 1,
      complete: false,
      alreadyRecorded: true,
    })
  })

  it('skipping ahead: 409 conflict with the current count', async () => {
    signedIn()
    vi.mocked(captureGradingMediaCore).mockResolvedValueOnce({
      success: false,
      error: "Image 3 can't be recorded yet: 1 of 3 images are recorded.",
      code: 'out_of_sequence',
      currentCount: 1,
    })

    const body = await expectError(await uploadMedia(multipart({ file: jpeg(), expectedImageNumber: '3' }), jobParams()), 409, 'conflict')
    expect(body.currentCount).toBe(1)
  })

  it.each(['0x2', '-1', 'two', '1.5', ''])('expectedImageNumber "%s": 400 before the core', async (value) => {
    signedIn()

    await expectError(await uploadMedia(multipart({ file: jpeg(), expectedImageNumber: value }), jobParams()), 400, 'invalid', 'Invalid image number.')
    expect(captureGradingMediaCore).not.toHaveBeenCalled()
  })

  it('a body that is not multipart: 400', async () => {
    signedIn()
    const request = new Request('http://x/api/mobile', {
      method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
      body: '{}',
    })

    await expectError(await uploadMedia(request, jobParams()), 400, 'invalid')
  })

  // These run the REAL core: its schema rejects the image before any lookup.
  it.each([
    ['over 5MB', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' }), 'Captured image must be smaller than 5MB.'],
    ['a GIF', new File([new Uint8Array(3)], 'x.gif', { type: 'image/gif' }), 'Unsupported image format.'],
    ['an empty file', new File([], 'empty.jpg', { type: 'image/jpeg' }), 'A captured image is required.'],
  ])('%s: 400 with the existing validation message (real core)', async (_name, file, message) => {
    signedIn()

    await expectError(await uploadMedia(multipart({ file }), jobParams()), 400, 'invalid', message)
  })

  it('no file field: 400 (real core)', async () => {
    signedIn()

    await expectError(await uploadMedia(multipart({ expectedImageNumber: '1' }), jobParams()), 400, 'invalid', 'A captured image is required.')
  })

  it.each([
    ['Only suppliers can capture grading images.', 403, 'forbidden'],
    ['Your supplier account must be verified before capturing grading images.', 403, 'forbidden'],
    ['This grading job does not exist, or you do not have permission to use it.', 404, 'not_found'],
    ['This grading job is not currently active.', 409, 'conflict'],
    ['The image could not be uploaded.', 502, 'upstream'],
    ['The image could not be saved.', 500, 'internal'],
    ['Invalid image number.', 400, 'invalid'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(captureGradingMediaCore).mockResolvedValueOnce({ success: false, error: message })

    await expectError(await uploadMedia(multipart({ file: jpeg() }), jobParams()), status, code, message)
  })
})

describe('POST /api/mobile/grading-jobs/:id/cancel', () => {
  it('cancelled: 200 { success: true }; the core gets the Bearer context and the job id', async () => {
    signedIn()
    vi.mocked(cancelGradingJobCore).mockResolvedValue({ success: true })

    const response = await cancelJob(post(), jobParams())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ success: true })
    expect(cancelGradingJobCore).toHaveBeenCalledWith(CTX, JOB_ID)
  })

  it('already finished: 409 with alreadyFinished', async () => {
    signedIn()
    vi.mocked(cancelGradingJobCore).mockResolvedValue({
      success: false,
      error: 'This grading job has already finished and can no longer be cancelled.',
      alreadyFinished: true,
    })

    const body = await expectError(await cancelJob(post(), jobParams()), 409, 'conflict')
    expect(body.alreadyFinished).toBe(true)
  })

  it.each([
    ['Only suppliers can cancel grading.', 403, 'forbidden'],
    ['Your supplier account must be verified before cancelling grading.', 403, 'forbidden'],
    ['Grading could not be cancelled. Please try again.', 500, 'internal'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(cancelGradingJobCore).mockResolvedValue({ success: false, error: message })

    await expectError(await cancelJob(post(), jobParams()), status, code, message)
  })
})
