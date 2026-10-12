'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { publishToLiveSessionChannel } from '../realtime/publish-to-live-session-channel'
import type { StartLiveGradingJobResult } from '../types'

// Inline live-grading: calls create_grading_job() and returns the job id
// (rather than redirecting) so the live page can open the capture panel
// without navigating. Bound with liveSessionId via .bind(null,
// liveSessionId) at the call site.
export async function startLiveGradingJob(
  liveSessionId: string,
  _previousState: StartLiveGradingJobResult | null,
  _formData: FormData
): Promise<StartLiveGradingJobResult> {
  const supabase = await createClient()
 
  const {
    data: { user },
  } = await supabase.auth.getUser()
 
  if (!user) {
    return { success: false, error: 'You must be signed in to run grading.' }
  }
 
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
 
  // Friendly early check for an active (Pending/Processing) job. The RPC
  // and the grading_jobs_one_active_per_presentation unique index are the
  // real guards; this just saves a round trip.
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
  try {
    await publishToLiveSessionChannel(supabase, liveSessionId, 'grading_started', {
      presentationId: activePresentation.id,
    })
  } catch (error) {
    console.error(
      `Failed to broadcast grading_started for session ${liveSessionId}:`,
      error
    )
  }
 
  return {
    success: true,
    gradingJobId,
    presentationId: activePresentation.id,
  }
}