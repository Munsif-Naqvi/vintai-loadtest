import type { SupabaseClient } from '@supabase/supabase-js'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import type { StartLiveGradingJobResult } from '../types'
import { publishGradingToRoom, safely } from '../realtime/live-room'

// Grading-job creation shared by the web action and the mobile route.
// create_grading_job() (SECURITY DEFINER) is the authority: ownership, Live,
// the 60-minute cap, the active presentation, one active job per
// presentation (unique index as the race guard). Checks here are early
// rejections. Mobile must use this, not the RPC, so viewers get grading_started.
export async function startGradingJobCore(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  liveSessionId: string
): Promise<StartLiveGradingJobResult> {
  const { supabase, user } = ctx

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can run grading.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before running grading.',
    }
  }

  // Used only for the duplicate check below; create_grading_job()
  // re-resolves and verifies the presentation itself.
  const activePresentation = await getActivePresentation(supabase, liveSessionId)

  if (!activePresentation) {
    return {
      success: false,
      error: 'No listing is currently being presented.',
    }
  }

  // Early check for an active job; the RPC and unique index are the real
  // guards. Saves a round trip.
  const { data: existingActiveJobs } = await supabase
    .from('grading_jobs')
    .select('id')
    .eq('presentation_id', activePresentation.id)
    .in('status', ['Pending', 'Processing'])
    .limit(1)

  if (existingActiveJobs && existingActiveJobs.length > 0) {
    return {
      success: false,
      error: 'A grading inspection is already in progress for this item.',
    }
  }

  const { data, error } = await supabase.rpc('create_grading_job', {
    p_live_session_id: liveSessionId,
  })

  if (error?.message?.includes('already in progress')) {
    return {
      success: false,
      error: 'A grading inspection is already in progress for this item.',
    }
  }

  if (error) {
    return {
      success: false,
      error:
        'Grading could not be started. The session may not be live, or no listing is currently being presented.',
    }
  }

  const gradingJobId = Array.isArray(data) ? data[0]?.grading_job_id : undefined

  if (!gradingJobId) {
    return { success: false, error: 'Grading could not be started.' }
  }

  // Tell viewers grading started. Non-fatal: the job already exists.
  await safely('grading started', liveSessionId, () =>
    publishGradingToRoom(liveSessionId, { status: 'started', presentationId: activePresentation.id })
  )

  return {
    success: true,
    gradingJobId,
    presentationId: activePresentation.id,
  }
}
