'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getLiveInput } from '@/lib/cloudflare/stream'
import type { LiveIngestResult } from '../types'

interface LoadedSession {
  cloudflare_stream_id: string | null
}

// Fixes a real gap: ingest credentials were previously only ever visible
// once, inline on the Start button's own result, and lost the moment the
// supplier navigated elsewhere (nothing was persisted). Cloudflare
// actually returns the same rtmps/rtmp object, including the stream key,
// on every GET — not just at creation — so this lets a verified supplier
// re-fetch their own session's credentials at any time, not only in the
// instant after clicking Start.
//
// Bound with the target sessionId via .bind(null, sessionId) at the call
// site, same pattern as the other lifecycle actions.
export async function getLiveSessionIngest(
  sessionId: string,
  _previousState: LiveIngestResult | null,
  _formData: FormData
): Promise<LiveIngestResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to view broadcast details.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can view broadcast details.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified to view broadcast details.',
    }
  }

  // Explicit ownership check via query condition, same reasoning as
  // startLiveSession.ts — live_sessions has a public-read policy for
  // Live sessions, so this must not rely on row visibility alone. Only a
  // currently Live session with an associated Cloudflare input is
  // eligible — an Ended/Expired/Scheduled session has nothing to fetch.
  const { data: session, error } = await supabase
    .from('live_sessions')
    .select('cloudflare_stream_id')
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .eq('status', 'Live')
    .single<LoadedSession>()

  if (error || !session) {
    return {
      success: false,
      error: 'This live session does not exist, does not belong to you, or is not currently live.',
    }
  }

  if (!session.cloudflare_stream_id) {
    return {
      success: false,
      error: 'This live session has no associated broadcast.',
    }
  }

  try {
    const liveInput = await getLiveInput(session.cloudflare_stream_id)
    return { success: true, ingest: liveInput.ingest }
  } catch {
    return {
      success: false,
      error: 'Broadcast details could not be retrieved right now. Please try again.',
    }
  }
}