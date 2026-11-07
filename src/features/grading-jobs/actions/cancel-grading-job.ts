'use server'

import { createClient } from '@/lib/supabase/server'
import { cancelGradingJobCore } from '../server/cancel-grading-core'
import type { CancelGradingJobResult } from '../types'

// Cookie auth only; the checks, cancel_grading_job() and the viewer
// re-broadcast live in cancelGradingJobCore(), shared with the mobile
// route.
export async function cancelGradingJob(gradingJobId: string): Promise<CancelGradingJobResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to cancel grading.' }
  }

  return cancelGradingJobCore({ supabase, user }, gradingJobId)
}
