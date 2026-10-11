'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getOwnedGradingJob } from '../queries/get-owned-grading-job'
import { getGradingJobResult } from '../queries/get-grading-job-result'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'
import type { CancelGradingJobResult } from '../types'

// cancel_grading_job() (SECURITY DEFINER) checks ownership and only
// cancels Pending/Processing jobs. The checks below are early, friendly
// rejections.
export async function cancelGradingJob(gradingJobId: string): Promise<CancelGradingJobResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to cancel grading.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can cancel grading.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before cancelling grading.',
    }
  }

  const { error } = await supabase.rpc('cancel_grading_job', {
    p_grading_job_id: gradingJobId,
  })

  if (error?.message?.includes('already finished')) {
    return {
      success: false,
      error: 'This grading job has already finished and can no longer be cancelled.',
      alreadyFinished: true,
    }
  }

  if (error) {
    return { success: false, error: 'Grading could not be cancelled. Please try again.' }
  }

  // Clear viewers' "Verifying…" state. Non-fatal: already persisted.
  try {
    const job = await getOwnedGradingJob(supabase, gradingJobId)
    const result = await getGradingJobResult(supabase, gradingJobId)

    if (job && result) {
      await broadcastGradingResult(job.live_session_id, job.presentation_id, gradingJobId, result)
    }
  } catch (broadcastError) {
    console.error(`Failed to broadcast cancellation for grading job ${gradingJobId}:`, broadcastError)
  }

  return { success: true }
}
