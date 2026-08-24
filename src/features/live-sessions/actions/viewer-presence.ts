'use server'

import { createClient } from '@/lib/supabase/server'

// Thin wrappers over the SECURITY DEFINER RPCs — all real validation
// (session eligibility, token/session matching, expiration) happens
// inside those functions, not here. These actions are called directly
// from WebRtcPlayer (a client component) — not form-bound, since these
// are periodic/programmatic calls, not form submissions, matching how
// getPresentedListingDetails is already called directly elsewhere in
// this codebase. No auth check of any kind here — viewers are
// explicitly, intentionally unauthenticated for this entire feature.

// Returns null on any failure (ineligible session, or the call itself
// erroring) — callers must treat null as "don't show/track a count,"
// never as something that should interfere with playback. This is the
// same fail-open-and-hide philosophy used for the Google address
// recognition layer's 'unavailable' case elsewhere in this project.
export async function registerLiveSessionViewer(liveSessionId: string): Promise<string | null> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('register_live_session_viewer', {
    p_live_session_id: liveSessionId,
  })

  if (error) {
    console.error('registerLiveSessionViewer failed:', error)
    return null
  }

  return (data as string | null) ?? null
}

// Returns false on failure OR when the RPC itself reports the token
// wasn't found (already expired/unknown) — the caller (WebRtcPlayer) is
// expected to treat false as "re-register," not as an error to surface
// to the viewer. A heartbeat failing must never affect playback.
export async function heartbeatLiveSessionViewer(
  viewerToken: string,
  liveSessionId: string
): Promise<boolean> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('heartbeat_live_session_viewer', {
    p_viewer_token: viewerToken,
    p_live_session_id: liveSessionId,
  })

  if (error) {
    console.error('heartbeatLiveSessionViewer failed:', error)
    return false
  }

  return data === true
}

// Returns null on failure — the UI (LiveViewerCount) treats null as
// "hide the count," per the spec's explicit failure-behavior
// requirement, never as an error state shown to the person watching.
export async function getLiveSessionViewerCount(liveSessionId: string): Promise<number | null> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('get_live_session_viewer_count', {
    p_live_session_id: liveSessionId,
  })

  if (error) {
    console.error('getLiveSessionViewerCount failed:', error)
    return null
  }

  return typeof data === 'number' ? data : null
}

// Best-effort only, per the spec — errors here are deliberately
// swallowed rather than surfaced anywhere, since this is called from a
// component that is in the process of being torn down (unmount/page
// leave) and there is nothing meaningful left to show a failure to.
// Expiration remains the actual correctness mechanism regardless of
// whether this succeeds.
export async function unregisterLiveSessionViewer(viewerToken: string): Promise<void> {
  try {
    const supabase = await createClient()
    await supabase.rpc('unregister_live_session_viewer', { p_viewer_token: viewerToken })
  } catch (error) {
    console.error('unregisterLiveSessionViewer failed (non-fatal, expiration will handle it):', error)
  }
}