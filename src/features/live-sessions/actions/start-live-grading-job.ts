'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { publishToLiveSessionChannel } from '../realtime/publish-to-live-session-channel'
import type { StartLiveGradingJobResult } from '../types'

// Sibling of createGradingJob.ts (actions/create-grading-job.ts), which
// remains untouched and still backs the standalone /supplier/grading/
// [gradingJobId] route. This action exists specifically for the new
// inline live-grading workflow (Milestone D): it calls the exact same
// create_grading_job() RPC — no changes to that function, no new
// database objects — but returns the created job's id instead of
// redirecting, so the calling component can open an inline capture
// panel without navigating away from the live broadcast page.
//
// Bound with the target liveSessionId via .bind(null, liveSessionId) at
// the call site, matching createGradingJob's own convention.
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
 
  // Resolved here (reusing the existing getActivePresentation query,
  // unchanged) both to know what to check for duplicates against below,
  // and because create_grading_job() itself independently re-resolves
  // and re-verifies the same thing server-side — this is not trusted as
  // the actual authorization, only used for the duplicate-prevention
  // check that follows.
  const activePresentation = await getActivePresentation(supabase, liveSessionId)
 
  if (!activePresentation) {
    return {
      success: false,
      error: 'No listing is currently being presented.',
    }
  }
 
  // Early, friendly duplicate check: an active (Pending/Processing) job
  // for this presentation blocks a new one. Cancelled/Completed/Failed
  // jobs don't. Since 20261011120100_grading_job_cancellation.sql this is
  // no longer the only guard — create_grading_job() re-checks it and the
  // grading_jobs_one_active_per_presentation unique index makes it
  // race-proof — so this mainly avoids an RPC round trip.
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
 
  // Optional viewer affordance ("grading may show an appropriate
  // 'grading in progress' state if useful" — reseller live-viewer
  // integration milestone). Non-fatal and separate from the job-creation
  // result above: a failure to notify viewers must never affect the
  // supplier's own successful grading-start response, since the job
  // itself is already correctly created regardless.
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