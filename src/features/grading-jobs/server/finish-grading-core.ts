import type { SupabaseClient } from '@supabase/supabase-js'
import { processGradingJob } from '../ai/process-grading-job'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import type { GradingJobResult } from '../types'

// Runs grading once a job has three images, then tells viewers. Used for
// the 3rd upload and to resume a job left Pending with all three.
// processGradingJob() guards against duplicates: Pending -> Processing is
// one conditional UPDATE, so only one concurrent call reaches OpenAI, and
// its result writes require status = 'Processing', so a job Cancelled
// meanwhile is never overwritten.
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
