'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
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

  // Best-effort duplicate-prevention using only the existing
  // grading_jobs_select_own RLS policy (no new database objects, no
  // schema change, per the milestone's explicit constraint). The
  // client-side "disable Grade Item while an inspection is active" state
  // is the primary safeguard for the normal UI flow; this is the
  // backend-side complement for anything that bypasses that (a second
  // tab, a replayed request, etc.) — not a hard database constraint, so
  // it does not fully close every race, but it uses what already exists
  // rather than introducing something new.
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

  return {
    success: true,
    gradingJobId,
    presentationId: activePresentation.id,
  }
}