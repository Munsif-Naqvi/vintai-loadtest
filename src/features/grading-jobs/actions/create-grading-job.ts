'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateGradingJobResult } from '../types'

// Bound with the target liveSessionId via .bind(null, liveSessionId) at
// the call site. Deliberately takes a liveSessionId, not a
// presentationId — "run grading for the listing currently being
// presented," not "create a grading job for whichever presentation_id
// the client supplies." The server resolves the active Presentation
// itself, inside create_grading_job() (see migrations); the client has
// no way to name a specific presentation_id at all.
//
// The role/verification checks below are the same early, friendly
// rejection every other lifecycle action performs. Ownership of the live
// session, its Live status, and resolution of the active Presentation are
// all enforced explicitly inside the SECURITY DEFINER function — not via
// RLS, since grading_jobs intentionally has no client INSERT policy.
export async function createGradingJob(
  liveSessionId: string,
  _previousState: CreateGradingJobResult | null,
  _formData: FormData
): Promise<CreateGradingJobResult> {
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

  const { data, error } = await supabase.rpc('create_grading_job', {
    p_live_session_id: liveSessionId,
  })

  // The one RPC error worth surfacing as-is: another active (Pending/
  // Processing) job already exists for this presentation.
  if (error?.message?.includes('already in progress')) {
    return { success: false, error: 'A grading inspection is already in progress for this item.' }
  }

  if (error) {
    // create_grading_job() raises for: session not owned/not found,
    // session not Live, no active presentation. All collapse to one
    // generic message rather than surfacing the raw exception text.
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

  revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)

  redirect(`/supplier/grading/${gradingJobId}`)
}