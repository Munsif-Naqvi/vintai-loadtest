import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobMediaCount } from '../queries/get-grading-job-media-count'
import { captureGradingMediaSchema, MIME_TYPE_EXTENSIONS } from '../validation/capture-media'
import { finishGradingJob } from './finish-grading-core'
import type { CaptureGradingMediaResult } from '../types'

// Grading-image upload shared by the web action and the mobile route
// (caller authenticates and passes a user-scoped client). The image number
// is always count + 1, never client-chosen; the 3rd image runs grading.
//
// Retry safety:
// - Each attempt has its own path (`${jobId}/${n}-${uuid}.ext`), so leftover
//   files never block a retry; a failed recording deletes only its own.
// - expectedImageNumber (mobile) makes a retry after a lost response safe:
//   an already-recorded image is acknowledged, skipping ahead is refused.
// - A Pending job with all three images (processing never started) resumes.
// The unique (grading_job_id, image_number) constraint backs up races.

const STORAGE_BUCKET = 'grading-job-media'
const MAX_IMAGES = 3

export type GradingImageResult = { ok: true; file: File } | { ok: false; error: string }

// Exported so the web action can reject a bad image before its sign-in check.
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

  // Not Pending: nothing to record (a client that lost a response polls).
  if (gradingJob.status !== 'Pending') {
    return { success: false, error: 'This grading job is not currently active.' }
  }

  const existingCount = await getGradingJobMediaCount(supabase, gradingJobId)

  if (expectedImageNumber !== undefined) {
    if (expectedImageNumber <= existingCount) {
      // Already recorded (lost response); if all three, resume processing.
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
    // All three recorded but still Pending: resume processing.
    const grading = await finishGradingJob(supabase, gradingJob)
    return { success: true, imageNumber: MAX_IMAGES, complete: true, grading: grading ?? undefined }
  }

  const imageNumber = existingCount + 1
  const { file } = image
  const extension = MIME_TYPE_EXTENSIONS[file.type] ?? 'jpg'

  // Job id first, as the bucket's SELECT policy expects; the suffix keeps
  // attempts apart.
  const storagePath = `${gradingJobId}/${imageNumber}-${randomUUID()}.${extension}`

  // Service role: the bucket has no client INSERT policy.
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
