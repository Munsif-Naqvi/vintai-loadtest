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

// Bound with the target gradingJobId via .bind(null, gradingJobId) at the
// call site. image_number is always server-computed from the existing
// count — the client never supplies it, so it can't be spoofed or
// duplicated by the request itself.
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

  // RLS-scoped read (see getOwnedGradingJob's comment): a successful
  // result here already proves ownership through
  // grading_job -> presentation -> live_session -> supplier_id.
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

  // First path segment is the grading_job_id, matching the convention
  // the existing grading-job-media bucket SELECT policy already assumes
  // (storage.foldername(name))[1] — no Storage policy changes needed.
  const storagePath = `${gradingJobId}/${imageNumber}.${extension}`

  // Service-role client: the grading-job-media bucket has no client
  // INSERT policy (see the original Storage RLS migration). All
  // authorization has already been established explicitly above; this is
  // one narrow, backend-only write, not a broad policy change.
  const serviceClient = createServiceRoleClient()

  const { error: uploadError } = await serviceClient.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file, { contentType: file.type })

  if (uploadError) {
    return { success: false, error: 'The image could not be uploaded.' }
  }

  // The database row is created through the narrow SECURITY DEFINER RPC
  // (create_grading_job_media), which independently re-verifies
  // ownership and status via auth.uid() rather than trusting this
  // action's own checks — grading_job_media has no client INSERT policy
  // either.
  const { error: insertError } = await supabase.rpc('create_grading_job_media', {
    p_grading_job_id: gradingJobId,
    p_image_number: imageNumber,
    p_storage_path: storagePath,
  })

  if (insertError) {
    // Clean up the orphaned Storage object rather than leaving it behind
    // with no database record pointing to it.
    await serviceClient.storage.from(STORAGE_BUCKET).remove([storagePath])

    return { success: false, error: 'The image could not be saved.' }
  }

  const complete = imageNumber >= MAX_IMAGES

  if (!complete) {
    return { success: true, imageNumber, complete: false }
  }

  // Exactly 3 valid images now exist — invoke the existing grading
  // processor (Milestone 5.3). This action is a Server Action: it
  // already runs exclusively server-side, so calling processGradingJob()
  // here never exposes it, OPENAI_API_KEY, or the service-role client to
  // the browser, and does not duplicate the OpenAI request — it's the
  // single existing processing entry point, invoked, not reimplemented.
  //
  // Called synchronously (awaited) rather than fired off in the
  // background: this milestone deliberately avoids introducing queue/
  // worker infrastructure, and processGradingJob() is contracted (and
  // tested, 5.3) to always resolve to a result rather than throw. The
  // try/catch below is a last-resort guard only — the 3rd image is
  // already safely persisted regardless of how processing goes, so an
  // unexpected throw here must not break this action's own success
  // response.
  try {
    await processGradingJob(gradingJobId)
  } catch {
    // Deliberately swallowed — see comment above. The job's own
    // persisted status/failure_reason (read below) is the source of
    // truth for what happened, not this action's control flow.
  }

  // The UI reads the persisted result — verification_result and every
  // AI field are read back exactly as processGradingJob() wrote them,
  // never recomputed here.
  const grading = await getGradingJobResult(supabase, gradingJobId)

  // Notify any viewers currently watching this live session, via
  // Realtime Broadcast (Milestone D) — see broadcast-grading-result.ts
  // for why Broadcast rather than postgres_changes. Deliberately
  // non-fatal and separate from the processing try/catch above: a
  // failure to notify viewers must never affect the supplier's own
  // successful capture/result response, since the 3rd image and its
  // grading result are already safely persisted regardless.
  if (grading) {
    try {
      await broadcastGradingResult(
        gradingJob.live_session_id,
        gradingJob.presentation_id,
        gradingJobId,
        grading
      )
    } catch (error) {
      // Non-fatal to the response — see comment above — but no longer
      // silent: a swallowed-and-unlogged error here is exactly what made
      // a real Realtime Authorization auth issue (2026-08-16) invisible
      // for a full test cycle. Logged, not surfaced to the supplier.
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