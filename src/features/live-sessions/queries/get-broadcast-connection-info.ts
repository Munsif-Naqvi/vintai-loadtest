'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getLiveInput } from '@/lib/cloudflare/stream'
import type { BroadcastConnectionInfo } from '../types'

interface LoadedSession {
  cloudflare_stream_id: string | null
}

// Same ownership pattern as getLiveSessionIngest.ts, deliberately
// duplicated rather than reused, because the two actions return
// different-shaped results by design: this one gives the browser
// broadcaster only what it needs (the WHIP publish URL), never the
// RTMPS/RTMP credentials — "the minimum browser-safe information
// required to establish the broadcast."
//
// Called directly (not bound as a form action) — the browser broadcaster
// invokes this on mount/on-demand, not via a submitted form.
export async function getBroadcastConnectionInfo(
  sessionId: string
): Promise<BroadcastConnectionInfo> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to broadcast.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can broadcast.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before broadcasting.',
    }
  }

  // Explicit ownership check via query condition, not inferred from row
  // visibility alone — live_sessions has a public-read policy for Live
  // sessions, so this must not rely on row visibility alone. The client
  // never supplies a Cloudflare stream ID; it is resolved here from the
  // session the caller has already been proven to own.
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

    if (!liveInput.ingest.webRtcPublishUrl) {
      return {
        success: false,
        error: 'Browser broadcasting is not available for this session.',
      }
    }

    return { success: true, webRtcPublishUrl: liveInput.ingest.webRtcPublishUrl }
  } catch {
    return {
      success: false,
      error: 'Broadcast connection details could not be retrieved right now. Please try again.',
    }
  }
}