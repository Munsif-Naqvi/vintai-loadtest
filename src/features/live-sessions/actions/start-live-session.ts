'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateLiveSessionResult } from '../types'

const GRACE_PERIOD_MS = 12 * 60 * 60 * 1000

// Bound with the target sessionId via .bind(null, sessionId) at the call
// site, same pattern as the listings lifecycle actions
// (publishListing/archiveListing/restoreListing).
//
// This is a lifecycle transition, not an edit: the update payload is
// { status: 'Live', started_at: now } only — no other column is ever
// written here. cloudflare_stream_id is never touched, and no
// Presentation row is created.
export async function startLiveSession(
  sessionId: string,
  _previousState: CreateLiveSessionResult | null,
  _formData: FormData
): Promise<CreateLiveSessionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to start a live session.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can start live sessions.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before starting a live session.',
    }
  }

  const now = new Date()
  const nowIso = now.toISOString()

  // "No later than 12 hours after scheduled_start_at" is equivalent to
  // "scheduled_start_at is no earlier than (now - 12 hours)" — a single
  // column comparison, which is what lets the grace-period rule be
  // enforced as part of the same atomic update below rather than checked
  // in a separate query beforehand and trusted.
  const graceWindowStartIso = new Date(now.getTime() - GRACE_PERIOD_MS).toISOString()

  // Ownership, current status, and the grace window are all enforced
  // directly in this single mutation's WHERE conditions:
  //   id = sessionId
  //   AND supplier_id = authenticated user
  //   AND status = 'Scheduled'
  //   AND scheduled_start_at >= (now - 12h)
  // Live -> Live, Ended -> Live, and Expired -> Live are all excluded by
  // the status = 'Scheduled' condition alone, not by separate checks.
  const { data, error } = await supabase
    .from('live_sessions')
    .update({ status: 'Live', started_at: nowIso })
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .eq('status', 'Scheduled')
    .gte('scheduled_start_at', graceWindowStartIso)
    .select('id')

  if (error) {
    return { success: false, error: 'This live session could not be started.' }
  }

  if (!data || data.length === 0) {
    // Covers: session doesn't exist, belongs to another supplier, isn't
    // currently Scheduled, or is outside its 12-hour start window — all
    // collapse to one message rather than leaking which case it was.
    return {
      success: false,
      error:
        'This live session could not be started. It may not exist, may not belong to you, may not currently be scheduled, or may be outside its 12-hour start window.',
    }
  }

  revalidatePath('/supplier/live-sessions')

  return { success: true }
}