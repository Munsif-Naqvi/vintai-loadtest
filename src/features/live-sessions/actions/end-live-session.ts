'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateLiveSessionResult } from '../types'

// Mirrors startLiveSession.ts's structure exactly. Bound with the target
// sessionId via .bind(null, sessionId) at the call site.
//
// This is a lifecycle transition, not an edit: the update payload is
// { status: 'Ended', ended_at: now } only. started_at, scheduled_start_at,
// and cloudflare_stream_id are never written here. No Presentation is
// touched — closing an active Presentation on session end is deferred to
// the Presentation lifecycle milestone, per the stated boundary.
export async function endLiveSession(
  sessionId: string,
  _previousState: CreateLiveSessionResult | null,
  _formData: FormData
): Promise<CreateLiveSessionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to end a live session.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can end live sessions.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before ending a live session.',
    }
  }

  // Ownership and current status are enforced directly in this single
  // mutation's WHERE conditions — not checked in a separate read
  // beforehand, which would leave a race window between the check and
  // the write. Scheduled -> Ended, Ended -> Ended, and Expired -> Ended
  // are all excluded by the status = 'Live' condition alone.
  const { data, error } = await supabase
    .from('live_sessions')
    .update({ status: 'Ended', ended_at: new Date().toISOString() })
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .eq('status', 'Live')
    .select('id')

  if (error) {
    return { success: false, error: 'This live session could not be ended.' }
  }

  if (!data || data.length === 0) {
    // Covers: session doesn't exist, belongs to another supplier, or
    // isn't currently Live — all collapse to one message rather than
    // leaking which case it was.
    return {
      success: false,
      error:
        'This live session could not be ended. It may not exist, may not belong to you, or may not currently be live.',
    }
  }

  revalidatePath('/supplier/live-sessions')

  return { success: true }
}