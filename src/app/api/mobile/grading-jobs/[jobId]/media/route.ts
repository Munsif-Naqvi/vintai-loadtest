import { getBearerContext } from '@/lib/supabase/bearer'
import { captureGradingMediaCore } from '@/features/grading-jobs/server/capture-media-core'
import { errorFromMessage, mobileError, mobileJson, PROFILE_ERRORS, readId, type ErrorTable } from '@/lib/api/mobile-route'
import { serializeGradingResult } from '@/lib/api/serialize-grading'

export const runtime = 'nodejs'

// #11 One grading image (multipart: `file`, optional `expectedImageNumber`)
// through the M1.9 pipeline: validation (captureGradingMediaSchema: JPEG/
// PNG/WebP up to 5MB), ownership, ordering, the per-attempt upload path,
// recording, and grading on the 3rd image. If a response is lost, retry
// with the same expectedImageNumber, or poll the result once the job is
// no longer Pending.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  ['This grading job does not exist, or you do not have permission to use it.', 'not_found'],
  ['This grading job is not currently active.', 'conflict'],
  ['The image could not be uploaded.', 'upstream'],
  ['The image could not be saved.', 'internal'],
]

const IMAGE_NUMBER = /^[1-9][0-9]*$/

export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'jobId')
  if (!id.ok) return id.response

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return mobileError('invalid', 'Request body must be multipart/form-data.')
  }

  const rawExpected = form.get('expectedImageNumber')
  let expectedImageNumber: number | undefined

  if (rawExpected !== null) {
    if (typeof rawExpected !== 'string' || !IMAGE_NUMBER.test(rawExpected)) {
      return mobileError('invalid', 'Invalid image number.')
    }
    expectedImageNumber = Number(rawExpected)
  }

  const result = await captureGradingMediaCore(auth.ctx, id.id, { file: form.get('file'), expectedImageNumber })

  if (!result.success) {
    if (result.code === 'out_of_sequence') {
      return mobileError('conflict', result.error, { currentCount: result.currentCount })
    }
    // Unlisted failures are the image and image-number validation messages.
    return errorFromMessage(result.error, ERRORS, 'invalid')
  }

  return mobileJson({
    imageNumber: result.imageNumber,
    complete: result.complete,
    ...(result.alreadyRecorded ? { alreadyRecorded: true } : {}),
    ...(result.grading ? { grading: serializeGradingResult(result.grading) } : {}),
  })
}
