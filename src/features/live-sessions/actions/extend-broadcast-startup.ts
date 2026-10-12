'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'

// Authoritative startup timing, so the workspace can show the real
// deadline whether the extension was granted or refused.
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

// The one-time 2-minute startup extension. The grant itself is
// extend_broadcast_startup() — a single conditional UPDATE (see
// 20261012130000_broadcast_startup_extension.sql) — so repeated or
// concurrent requests can never extend more than once, and nothing here
// can move the deadline any other way. The checks below are the same early
// rejections the other session actions perform; the RPC re-checks
// ownership, status and the deadline against the database clock.
export async function extendBroadcastStartup(sessionId: string): Promise<ExtendBroadcastStartupResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, reason: 'unauthorized', error: 'You must be signed in to extend the startup window.', state: null }
  }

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

  // Refused (or failed): read the session back so the supplier sees why,
  // and the workspace can show the authoritative deadline.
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
