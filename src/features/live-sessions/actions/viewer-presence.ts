'use server'

import { createClient } from '@/lib/supabase/server'

// Thin wrappers over SECURITY DEFINER RPCs, which do all validation.
// Viewers are intentionally unauthenticated, so there's no auth check.
// All of these fail open: viewer counting must never affect playback.

// null on any failure: callers just don't track or show a count.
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

// false on failure or unknown/expired token; the caller re-registers.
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

// null on failure: the UI hides the count.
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

// Best-effort (called during unmount); errors are swallowed. Server-side
// expiry is the real mechanism.
export async function unregisterLiveSessionViewer(viewerToken: string): Promise<void> {
  try {
    const supabase = await createClient()
    await supabase.rpc('unregister_live_session_viewer', { p_viewer_token: viewerToken })
  } catch (error) {
    console.error('unregisterLiveSessionViewer failed (non-fatal, expiration will handle it):', error)
  }
}