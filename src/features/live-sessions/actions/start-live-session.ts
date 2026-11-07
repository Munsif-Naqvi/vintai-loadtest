'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { startLiveSessionCore } from '../server/start-live-session-core'
import type { LiveIngestResult } from '../types'

// Bound with sessionId via .bind(null, sessionId) at the call site.
//
// Cookie auth and cache revalidation only; verification, the go-live
// gate, ownership, the 12-hour window, Cloudflare and the atomic update
// live in startLiveSessionCore(), shared with the mobile route. The web
// result keeps its shape (no sessionId).
export async function startLiveSession(
  sessionId: string,
  _previousState: LiveIngestResult | null,
  _formData: FormData
): Promise<LiveIngestResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to start a live session.' }
  }

  const result = await startLiveSessionCore({ supabase, user }, sessionId)

  if (!result.success) {
    return result
  }

  revalidatePath('/supplier/live-sessions')

  return { success: true, ingest: result.ingest }
}
