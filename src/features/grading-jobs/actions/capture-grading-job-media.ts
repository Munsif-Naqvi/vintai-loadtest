'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobMediaCount } from '../queries/get-grading-job-media-count'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { processGradingJob } from '../ai/process-grading-job'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import { captureGradingMediaSchema, MIME_TYPE_EXTENSIONS } from '../validation/capture-media'
import type { CaptureGradingMediaResult } from '../types'

const STORAGE_BUCKET = 'grading-job-media'
const MAX_IMAGES = 3

// Bound with gradingJobId via .bind(null, gradingJobId) at the call site.
// image_number is computed server-side, never supplied by the client.
export async function captureGradingJobMedia(
  gradingJobId: string,
  _previousState: CaptureGradingMediaResult | null,
  formData: FormData
): Promise<CaptureGradingMediaResult> {
  const parsed = captureGradingMediaSchema.safeParse({
    file: formData.get('file'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid image.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to capture grading images.' }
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

  if (gradingJob.status !== 'Pending') {
    return { success: false, error: 'This grading job is not currently active.' }
  }

  const existingCount = await getGradingJobMediaCount(supabase, gradingJobId)

  if (existingCount >= MAX_IMAGES) {
    return {
      success: false,
      error: 'This grading job already has the maximum of 3 images.',
    }
  }

  const imageNumber = existingCount + 1
  const { file } = parsed.data
  const extension = MIME_TYPE_EXTENSIONS[file.type] ?? 'jpg'

  // First path segment is the job id, as the bucket's SELECT policy expects.
  const storagePath = `${gradingJobId}/${imageNumber}.${extension}`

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
    // Remove the orphaned Storage object.
    await serviceClient.storage.from(STORAGE_BUCKET).remove([storagePath])

    return { success: false, error: 'The image could not be saved.' }
  }

  const complete = imageNumber >= MAX_IMAGES

  if (!complete) {
    return { success: true, imageNumber, complete: false }
  }

  // Third image saved: run grading. Awaited rather than queued;
  // processGradingJob() resolves rather than throws, so the try/catch is
  // a last resort. The image is already persisted either way.
  try {
    await processGradingJob(gradingJobId)
  } catch {
    // Swallowed; the job's persisted status is the source of truth.
  }

  // Read back exactly as processGradingJob() wrote it, never recomputed.
  const grading = await getGradingJobResult(supabase, gradingJobId)

  // Notify viewers (see broadcast-grading-result.ts). Non-fatal: the
  // result is already persisted.
  if (grading) {
    try {
      await broadcastGradingResult(
        gradingJob.live_session_id,
        gradingJob.presentation_id,
        gradingJobId,
        grading
      )
    } catch (error) {
      // Logged, not surfaced to the supplier.
      console.error(
        `Failed to broadcast grading result for job ${gradingJobId}:`,
        error
      )
    }
  }

  return {
    success: true,
    imageNumber,
    complete: true,
    grading: grading ?? undefined,
  }
}