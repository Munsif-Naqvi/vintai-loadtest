'use server'

import { createClient } from '@/lib/supabase/server'
import { startGradingJobCore } from '../server/start-grading-core'
import type { StartLiveGradingJobResult } from '../types'

// Inline live-grading: returns the job id (rather than redirecting) so the
// live page can open the capture panel without navigating. Bound with
// liveSessionId via .bind(null, liveSessionId) at the call site.
//
// Cookie auth only; the checks, create_grading_job() and the
// grading_started broadcast live in startGradingJobCore(), shared with
// the mobile route.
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

  return startGradingJobCore({ supabase, user }, liveSessionId)
}
