import type { SupabaseClient } from '@supabase/supabase-js'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// One-time startup extension shared by the web action and the mobile route.
// extend_broadcast_startup() is one conditional UPDATE (owner, Verified,
// Live, not broadcasting or extended yet, before the deadline by DB clock),
// so concurrent requests can never extend twice.

// Server timing, so the workspace shows the real deadline either way.
export interface StartupTimingState {
  status: 'Scheduled' | 'Live' | 'Ended' | 'Expired'
  startedAt: string | null
  broadcastStartedAt: string | null
  startupExtendedAt: string | null
  serverNow: string
}

export type ExtendBroadcastStartupResult =
  | { success: true; state: StartupTimingState }
  | {
      success: false
      reason: 'already_extended' | 'broadcasting' | 'expired' | 'not_live' | 'unauthorized' | 'error'
      error: string
      state: StartupTimingState | null
    }

export async function extendStartup(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  sessionId: string
): Promise<ExtendBroadcastStartupResult> {
  const { supabase, user } = ctx

  const profile = await getProfileById(supabase, user.id)

  if (!profile || profile.role !== 'supplier' || profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      reason: 'unauthorized',
      error: 'Only verified suppliers can extend the startup window.',
      state: null,
    }
  }

  const { data, error } = await supabase.rpc('extend_broadcast_startup', {
    p_live_session_id: sessionId,
  })

  const granted = !error && Array.isArray(data) ? data[0] : undefined

  if (granted) {
    // The deadline moved; watch page and "starting soon" cards use cached data.
    refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(sessionId))
    return {
      success: true,
      state: {
        status: 'Live',
        startedAt: granted.started_at,
        broadcastStartedAt: null,
        startupExtendedAt: granted.startup_extended_at,
        serverNow: granted.server_now,
      },
    }
  }

  // Refused or failed: read back so the supplier sees why and the real deadline.
  const { data: session } = await supabase
    .from('live_sessions')
    .select('status, started_at, broadcast_started_at, startup_extended_at')
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .maybeSingle()

  if (!session) {
    return {
      success: false,
      reason: 'unauthorized',
      error: 'This live session does not exist, or does not belong to you.',
      state: null,
    }
  }

  const state: StartupTimingState = {
    status: session.status,
    startedAt: session.started_at,
    broadcastStartedAt: session.broadcast_started_at,
    startupExtendedAt: session.startup_extended_at,
    serverNow: new Date().toISOString(),
  }

  if (error) {
    return { success: false, reason: 'error', error: 'The startup window could not be extended. Please try again.', state }
  }
  if (session.status !== 'Live') {
    return { success: false, reason: 'not_live', error: 'This session is no longer live, so it can’t be extended.', state }
  }
  if (session.broadcast_started_at) {
    return { success: false, reason: 'broadcasting', error: 'Broadcasting has already started, so no extension is needed.', state }
  }
  if (session.startup_extended_at) {
    return { success: false, reason: 'already_extended', error: 'The extension has already been used for this session.', state }
  }
  return { success: false, reason: 'expired', error: 'The startup window has already ended, so it can’t be extended.', state }
}
