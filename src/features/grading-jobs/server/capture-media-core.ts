import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobMediaCount } from '../queries/get-grading-job-media-count'
import { captureGradingMediaSchema, MIME_TYPE_EXTENSIONS } from '../validation/capture-media'
import { finishGradingJob } from './finish-grading-core'
import type { CaptureGradingMediaResult } from '../types'

// Shared grading-image upload for the web Server Action
// (actions/capture-grading-job-media.ts) and the planned mobile route. The
// caller authenticates first and passes a client acting as that user
// (cookie or Bearer) plus the validated user.
//
// Three images per job (front, close-up, back), recorded in order: the
// image number is always count + 1, computed here, never chosen by the
// client. Recording the 3rd image runs grading (finishGradingJob).
//
// Retry safety:
// - Each attempt uploads to its own path, `${jobId}/${n}-${uuid}.ext`, so
//   a file left by an interrupted or failed attempt never blocks a retry.
//   A failed recording deletes only that attempt's file.
// - expectedImageNumber (sent by the mobile client) makes a retry after a
//   lost response safe: an image already recorded is acknowledged without
//   uploading again, and skipping ahead is refused with the current count.
// - A Pending job that already has all three images (processing never
//   started) is resumed instead of refused.
// grading_job_media's unique (grading_job_id, image_number) constraint
// remains the backstop against concurrent attempts.

const STORAGE_BUCKET = 'grading-job-media'
const MAX_IMAGES = 3

export type GradingImageResult = { ok: true; file: File } | { ok: false; error: string }

// Exported so the web action can keep rejecting a bad image before its
// sign-in check, exactly as it always has.
export function parseGradingImage(rawFile: unknown): GradingImageResult {
  const parsed = captureGradingMediaSchema.safeParse({ file: rawFile })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid image.' }
  }

  return { ok: true, file: parsed.data.file }
}

export async function captureGradingMediaCore(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  gradingJobId: string,
  input: { file: unknown; expectedImageNumber?: number }
): Promise<CaptureGradingMediaResult> {
  const { supabase, user } = ctx

  const image = parseGradingImage(input.file)

  if (!image.ok) {
    return { success: false, error: image.error }
  }

  const { expectedImageNumber } = input

  if (
    expectedImageNumber !== undefined &&
    (!Number.isInteger(expectedImageNumber) || expectedImageNumber < 1 || expectedImageNumber > MAX_IMAGES)
  ) {
    return { success: false, error: 'Invalid image number.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can capture grading images.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before capturing grading images.',
    }
  }

  // RLS-scoped read: a result proves ownership.
  const gradingJob = await getOwnedGradingJob(supabase, gradingJobId)

  if (!gradingJob) {
    return {
      success: false,
      error: 'This grading job does not exist, or you do not have permission to use it.',
    }
  }

  // Processing, Completed, Failed or Cancelled: nothing more to record.
  // A client whose last response was lost polls the result instead.
  if (gradingJob.status !== 'Pending') {
    return { success: false, error: 'This grading job is not currently active.' }
  }

  const existingCount = await getGradingJobMediaCount(supabase, gradingJobId)

  if (expectedImageNumber !== undefined) {
    if (expectedImageNumber <= existingCount) {
      // Already recorded (the earlier response was lost). If all three are
      // in, processing never started: resume it.
      if (existingCount >= MAX_IMAGES) {
        const grading = await finishGradingJob(supabase, gradingJob)
        return { success: true, imageNumber: expectedImageNumber, complete: true, grading: grading ?? undefined, alreadyRecorded: true }
      }
      return { success: true, imageNumber: expectedImageNumber, complete: false, alreadyRecorded: true }
    }

    if (expectedImageNumber > existingCount + 1) {
      return {
        success: false,
        error: `Image ${expectedImageNumber} can't be recorded yet: ${existingCount} of ${MAX_IMAGES} images are recorded.`,
        code: 'out_of_sequence',
        currentCount: existingCount,
      }
    }
  }

  if (existingCount >= MAX_IMAGES) {
    // All three recorded but still Pending: the request that recorded the
    // 3rd image never started processing. Resume it.
    const grading = await finishGradingJob(supabase, gradingJob)
    return { success: true, imageNumber: MAX_IMAGES, complete: true, grading: grading ?? undefined }
  }

  const imageNumber = existingCount + 1
  const { file } = image
  const extension = MIME_TYPE_EXTENSIONS[file.type] ?? 'jpg'

  // First path segment is the job id, as the bucket's SELECT policy
  // expects. The per-attempt suffix keeps attempts from colliding.
  const storagePath = `${gradingJobId}/${imageNumber}-${randomUUID()}.${extension}`

  // Service role: the bucket has no client INSERT policy. Authorization
  // was established above.
  const serviceClient = createServiceRoleClient()

  const { error: uploadError } = await serviceClient.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file, { contentType: file.type })

  if (uploadError) {
    return { success: false, error: 'The image could not be uploaded.' }
  }

  // The SECURITY DEFINER RPC re-verifies ownership and status itself.
  const { error: insertError } = await supabase.rpc('create_grading_job_media', {
    p_grading_job_id: gradingJobId,
    p_image_number: imageNumber,
    p_storage_path: storagePath,
  })

  if (insertError) {
    // Remove only this attempt's file; a recorded image is never touched.
    await serviceClient.storage.from(STORAGE_BUCKET).remove([storagePath])

    return { success: false, error: 'The image could not be saved.' }
  }

  if (imageNumber < MAX_IMAGES) {
    return { success: true, imageNumber, complete: false }
  }

  const grading = await finishGradingJob(supabase, gradingJob)

  return {
    success: true,
    imageNumber,
    complete: true,
    grading: grading ?? undefined,
  }
}
