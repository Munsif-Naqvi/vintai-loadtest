import { describe, it, expect, vi, beforeEach } from 'vitest'

// In-memory state the mocked modules below read and write.
const db = vi.hoisted(() => ({
  job: null as null | { id: string; status: string; owner: string; live_session_id: string; presentation_id: string },
  media: [] as Array<{ image_number: number; storage_path: string }>,
  objects: new Set<string>(),
  authUid: 'supplier-1',
  uploadFails: false,
  recordFails: false,
}))

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('../queries/get-owned-grading-job', () => ({
  // RLS-scoped: only the owner can read the job.
  getOwnedGradingJob: vi.fn(async () => (db.job && db.job.owner === db.authUid ? { ...db.job } : null)),
}))
vi.mock('../queries/get-grading-job-media-count', () => ({ getGradingJobMediaCount: vi.fn(async () => db.media.length) }))
vi.mock('../server/finish-grading-core', () => ({ finishGradingJob: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({
  createServiceRoleClient: vi.fn(() => ({
    storage: {
      from: () => ({
        // Like Storage without upsert: an existing path can't be overwritten.
        upload: vi.fn(async (path: string) => {
          if (db.uploadFails) return { error: { message: 'storage unavailable' } }
          if (db.objects.has(path)) return { error: { message: 'The resource already exists' } }
          db.objects.add(path)
          return { error: null }
        }),
        remove: removeSpy,
      }),
    },
  })),
}))

const removeSpy = vi.hoisted(() =>
  vi.fn(async (paths: string[]) => {
    paths.forEach((p) => db.objects.delete(p))
    return { error: null }
  })
)

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { finishGradingJob } from '../server/finish-grading-core'
import { captureGradingMediaCore } from '../server/capture-media-core'

const VERIFIED = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }
const GRADING = { status: 'Completed', verification_result: 'Match' }
const PATH = (n: number) => new RegExp(`^job-1/${n}-[0-9a-f-]{36}\\.jpg$`)

// The user client's create_grading_job_media(), following the real RPC
// (20260809194651): owner, Pending, image number 1-3, at most 3 images,
// unique (job, image_number) and unique storage_path.
const userClient = {
  rpc: vi.fn(async (_fn: string, args: { p_grading_job_id: string; p_image_number: number; p_storage_path: string }) => {
    if (db.recordFails) return { data: null, error: { message: 'connection reset' } }
    if (!db.job || db.job.owner !== db.authUid) return { data: null, error: { message: 'Grading job not found or not accessible.' } }
    if (db.job.status !== 'Pending') return { data: null, error: { message: 'This grading job is not currently active.' } }
    if (db.media.length >= 3) return { data: null, error: { message: 'This grading job already has the maximum of 3 images.' } }
    if (db.media.some((m) => m.image_number === args.p_image_number || m.storage_path === args.p_storage_path)) {
      return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } }
    }
    db.media.push({ image_number: args.p_image_number, storage_path: args.p_storage_path })
    return { data: [{ grading_job_media_id: `m-${args.p_image_number}` }], error: null }
  }),
  from: vi.fn(),
  auth: { getUser: vi.fn() },
}

const jpeg = (bytes = 3) => new File([new Uint8Array(bytes)], 'capture.jpg', { type: 'image/jpeg' })

const capture = (input: { file?: unknown; expectedImageNumber?: number } = {}, userId = 'supplier-1') =>
  captureGradingMediaCore({ supabase: userClient as never, user: { id: userId } }, 'job-1', {
    file: 'file' in input ? input.file : jpeg(),
    expectedImageNumber: input.expectedImageNumber,
  })

beforeEach(() => {
  db.job = { id: 'job-1', status: 'Pending', owner: 'supplier-1', live_session_id: 'session-1', presentation_id: 'pres-A' }
  db.media = []
  db.objects = new Set()
  db.authUid = 'supplier-1'
  db.uploadFails = false
  db.recordFails = false
  userClient.rpc.mockClear()
  removeSpy.mockClear()
  vi.mocked(createServiceRoleClient).mockClear()
  vi.mocked(getProfileById).mockReset().mockResolvedValue(VERIFIED as never)
  vi.mocked(finishGradingJob).mockReset().mockResolvedValue(GRADING as never)
})

describe('captureGradingMediaCore: validation and authorization', () => {
  it('valid JPEG: uploaded to a unique attempt path and recorded as image 1', async () => {
    expect(await capture()).toEqual({ success: true, imageNumber: 1, complete: false })
    expect(db.media).toHaveLength(1)
    expect(db.media[0].storage_path).toMatch(PATH(1))
    expect(db.objects.has(db.media[0].storage_path)).toBe(true)
  })

  it.each([
    ['unsupported type (GIF)', new File([new Uint8Array(3)], 'x.gif', { type: 'image/gif' }), 'Unsupported image format.'],
    ['over 5MB', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' }), 'Captured image must be smaller than 5MB.'],
    ['empty file', new File([], 'empty.jpg', { type: 'image/jpeg' }), 'A captured image is required.'],
    ['no file', null, 'A captured image is required.'],
  ])('%s: rejected before any lookup or upload', async (_name, file, error) => {
    expect(await capture({ file })).toEqual({ success: false, error })
    expect(getProfileById).not.toHaveBeenCalled()
    expect(createServiceRoleClient).not.toHaveBeenCalled()
  })

  it.each([0, 4, 1.5])('invalid expectedImageNumber %s: rejected before any lookup', async (n) => {
    expect(await capture({ expectedImageNumber: n })).toEqual({ success: false, error: 'Invalid image number.' })
    expect(getProfileById).not.toHaveBeenCalled()
  })

  it.each([
    ['no profile', null, 'No business profile found for this account.'],
    ['a reseller', { ...VERIFIED, role: 'reseller' }, 'Only suppliers can capture grading images.'],
    ['an unverified supplier', { ...VERIFIED, supplier_verification_status: 'Pending' }, 'Your supplier account must be verified before capturing grading images.'],
  ])('%s: rejected, nothing uploaded', async (_name, profile, error) => {
    vi.mocked(getProfileById).mockResolvedValue(profile as never)

    expect(await capture()).toEqual({ success: false, error })
    expect(db.objects.size).toBe(0)
  })

  it.each([
    ['missing job', () => (db.job = null)],
    ['job belonging to another supplier', () => (db.job!.owner = 'supplier-2')],
  ])('%s: one not-found message, nothing uploaded', async (_name, setup) => {
    setup()

    expect(await capture()).toEqual({
      success: false,
      error: 'This grading job does not exist, or you do not have permission to use it.',
    })
    expect(db.objects.size).toBe(0)
  })

  it.each(['Processing', 'Completed', 'Failed', 'Cancelled'])('%s job: not active, nothing uploaded or processed', async (status) => {
    db.job!.status = status

    expect(await capture()).toEqual({ success: false, error: 'This grading job is not currently active.' })
    expect(db.objects.size).toBe(0)
    expect(finishGradingJob).not.toHaveBeenCalled()
  })
})

describe('captureGradingMediaCore: ordering and idempotency', () => {
  it('web caller (no expectedImageNumber): front, close-up, back recorded 1, 2, 3 in order', async () => {
    expect(await capture()).toMatchObject({ imageNumber: 1, complete: false })
    expect(await capture()).toMatchObject({ imageNumber: 2, complete: false })
    expect(await capture()).toMatchObject({ imageNumber: 3, complete: true })
    expect(db.media.map((m) => m.image_number)).toEqual([1, 2, 3])
    db.media.forEach((m, i) => expect(m.storage_path).toMatch(PATH(i + 1)))
  })

  it('expectedImageNumber matching the next image: recorded', async () => {
    await capture({ expectedImageNumber: 1 })

    expect(await capture({ expectedImageNumber: 2 })).toEqual({ success: true, imageNumber: 2, complete: false })
    expect(db.media).toHaveLength(2)
  })

  it('already-recorded image (lost response, retried): acknowledged without uploading again', async () => {
    await capture({ expectedImageNumber: 1 })
    const objectsBefore = new Set(db.objects)

    expect(await capture({ expectedImageNumber: 1 })).toEqual({
      success: true,
      imageNumber: 1,
      complete: false,
      alreadyRecorded: true,
    })
    expect(db.media).toHaveLength(1)
    expect(db.objects).toEqual(objectsBefore)
  })

  it('skipping ahead: conflict with the current count, nothing uploaded', async () => {
    await capture({ expectedImageNumber: 1 })

    expect(await capture({ expectedImageNumber: 3 })).toEqual({
      success: false,
      error: "Image 3 can't be recorded yet: 1 of 3 images are recorded.",
      code: 'out_of_sequence',
      currentCount: 1,
    })
    expect(db.media).toHaveLength(1)
    expect(db.objects.size).toBe(1)
  })
})

describe('captureGradingMediaCore: retry and cleanup', () => {
  it('storage upload fails: nothing recorded, nothing to clean up', async () => {
    db.uploadFails = true

    expect(await capture()).toEqual({ success: false, error: 'The image could not be uploaded.' })
    expect(db.media).toHaveLength(0)
    expect(userClient.rpc).not.toHaveBeenCalled()
    expect(removeSpy).not.toHaveBeenCalled()
  })

  it('upload succeeds but recording fails: only this attempt’s file is deleted; recorded images untouched', async () => {
    await capture()
    const recordedPath = db.media[0].storage_path
    db.recordFails = true

    expect(await capture()).toEqual({ success: false, error: 'The image could not be saved.' })

    expect(removeSpy).toHaveBeenCalledTimes(1)
    const [[removed]] = removeSpy.mock.calls
    expect(removed).toHaveLength(1)
    expect(removed[0]).toMatch(PATH(2))
    expect(removed[0]).not.toBe(recordedPath)
    expect([...db.objects]).toEqual([recordedPath])
  })

  it('retry after an interrupted attempt (file left, never recorded): succeeds on a new unique path', async () => {
    await capture()
    // A previous attempt at image 2 uploaded its file and was killed
    // before recording it.
    const orphan = 'job-1/2-00000000-0000-4000-8000-000000000000.jpg'
    db.objects.add(orphan)

    expect(await capture({ expectedImageNumber: 2 })).toEqual({ success: true, imageNumber: 2, complete: false })
    expect(db.media[1].storage_path).toMatch(PATH(2))
    expect(db.media[1].storage_path).not.toBe(orphan)
    expect(removeSpy).not.toHaveBeenCalled()
  })

  it('two concurrent attempts at the same image: one recorded; the other deletes only its own file', async () => {
    const results = await Promise.all([capture(), capture()])

    expect(results.filter((r) => r.success)).toEqual([{ success: true, imageNumber: 1, complete: false }])
    expect(results.filter((r) => !r.success)).toEqual([{ success: false, error: 'The image could not be saved.' }])
    expect(db.media).toHaveLength(1)
    expect([...db.objects]).toEqual([db.media[0].storage_path])
    expect(removeSpy.mock.calls[0][0]).not.toContain(db.media[0].storage_path)
  })
})

describe('captureGradingMediaCore: processing trigger', () => {
  it('the 3rd recorded image triggers grading once, for the job (and its presentation), and returns the result', async () => {
    await capture()
    await capture()

    expect(finishGradingJob).not.toHaveBeenCalled()

    expect(await capture()).toEqual({ success: true, imageNumber: 3, complete: true, grading: GRADING })
    expect(finishGradingJob).toHaveBeenCalledTimes(1)
    expect(finishGradingJob).toHaveBeenCalledWith(userClient, expect.objectContaining({
      id: 'job-1',
      live_session_id: 'session-1',
      presentation_id: 'pres-A',
    }))
  })

  it('no result readable after grading: complete without a grading payload', async () => {
    await capture()
    await capture()
    vi.mocked(finishGradingJob).mockResolvedValue(null)

    expect(await capture()).toEqual({ success: true, imageNumber: 3, complete: true, grading: undefined })
  })

  it('Pending with all three recorded (processing never started), web retry: resumes grading, no upload', async () => {
    await capture()
    await capture()
    await capture()
    vi.mocked(finishGradingJob).mockClear()
    const objectsBefore = new Set(db.objects)

    expect(await capture()).toEqual({ success: true, imageNumber: 3, complete: true, grading: GRADING })
    expect(finishGradingJob).toHaveBeenCalledTimes(1)
    expect(db.objects).toEqual(objectsBefore)
  })

  it('Pending with all three recorded, mobile retry of image 3: acknowledged and grading resumed', async () => {
    await capture()
    await capture()
    await capture()
    vi.mocked(finishGradingJob).mockClear()

    expect(await capture({ expectedImageNumber: 3 })).toEqual({
      success: true,
      imageNumber: 3,
      complete: true,
      grading: GRADING,
      alreadyRecorded: true,
    })
    expect(finishGradingJob).toHaveBeenCalledTimes(1)
  })

  it('an incomplete set never triggers grading, even on an already-recorded retry', async () => {
    await capture({ expectedImageNumber: 1 })
    await capture({ expectedImageNumber: 2 })
    await capture({ expectedImageNumber: 2 })

    expect(finishGradingJob).not.toHaveBeenCalled()
  })
})
