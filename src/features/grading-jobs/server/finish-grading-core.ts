import type { SupabaseClient } from '@supabase/supabase-js'
import { processGradingJob } from '../ai/process-grading-job'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import type { GradingJobResult } from '../types'

// Runs grading once a job has its three images, then tells viewers.
// Shared by the upload core for the 3rd image and for resuming a job that
// was left Pending with all three images (e.g. the request that recorded
// the 3rd image was cut off before processing started).
//
// processGradingJob() is unchanged and is the duplicate-processing guard:
// Pending -> Processing is one conditional UPDATE, so of any concurrent
// calls exactly one reaches OpenAI; the rest return without writing. Its
// completion and failure writes are guarded by status = 'Processing', so
// a job Cancelled meanwhile is never overwritten by a late result.
export async function finishGradingJob(
  supabase: SupabaseClient,
  job: { id: string; live_session_id: string; presentation_id: string }
): Promise<GradingJobResult | null> {
  // Awaited rather than queued; processGradingJob() resolves rather than
  // throws, so the try/catch is a last resort.
  try {
    await processGradingJob(job.id)
  } catch {
    // Swallowed; the job's persisted status is the source of truth.
  }

  // Read back exactly as processGradingJob() wrote it, never recomputed.
  const grading = await getGradingJobResult(supabase, job.id)

  // Notify viewers (see broadcast-grading-result.ts). Non-fatal: the
  // result is already persisted.
  if (grading) {
    try {
      await broadcastGradingResult(job.live_session_id, job.presentation_id, job.id, grading)
    } catch (error) {
      // Logged, not surfaced to the supplier.
      console.error(`Failed to broadcast grading result for job ${job.id}:`, error)
    }
  }

  return grading
}
