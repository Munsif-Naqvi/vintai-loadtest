'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { endLiveSessionCore } from '../server/end-live-session-core'
import type { EndLiveSessionResult } from '../types'

// Bound with sessionId via .bind(null, sessionId) at the call site.
//
// Cookie auth and cache revalidation only; the RPC, viewer notification
// and Cloudflare cleanup live in endLiveSessionCore(), shared with the
// mobile route. A cleanup failure is returned as a warning and never
// undoes the Ended state.
export async function endLiveSession(
  sessionId: string,
  _previousState: EndLiveSessionResult | null,
  _formData: FormData
): Promise<EndLiveSessionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to end a live session.' }
  }

  const result = await endLiveSessionCore({ supabase, user }, sessionId)

  if (result.success) {
    revalidatePath('/supplier/live-sessions')
  }

  return result
}
