import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getOwnedLiveSession,
  type OwnedLiveSession,
} from '@/features/presentations/queries/get-presenting-context'

// Shared timing read for the supplier workspace page
// (app/supplier/live-sessions/[sessionId]/present) and the planned mobile
// timing route. The caller authenticates first and passes a client acting
// as that user (cookie or Bearer) plus the validated user.
//
// Ownership is getOwnedLiveSession's .eq('supplier_id', user.id). Nothing
// is computed here beyond the server clock: deadlines and expiry reasons
// stay in broadcast-lifecycle.ts, and the database enforces them.

// The lifecycle timestamps plus the server's clock, so a client can
// correct for device clock skew (see LiveSessionCountdown).
export interface LiveSessionTiming {
  status: OwnedLiveSession['status']
  startedAt: string | null
  broadcastStartedAt: string | null
  broadcastLastSeenAt: string | null
  startupExtendedAt: string | null
  endedAt: string | null
  serverNow: string
}

export type LiveSessionTimingResult =
  | { ok: true; session: OwnedLiveSession; timing: LiveSessionTiming }
  // Missing, another supplier's, or the read failed: one outcome, as the
  // workspace page has always treated them (never confirms existence).
  | { ok: false; reason: 'not_found' }

export async function getLiveSessionTiming(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  sessionId: string
): Promise<LiveSessionTimingResult> {
  const session = await getOwnedLiveSession(ctx.supabase, sessionId, ctx.user.id)

  if (!session) {
    return { ok: false, reason: 'not_found' }
  }

  return {
    ok: true,
    session,
    timing: {
      status: session.status,
      startedAt: session.started_at,
      broadcastStartedAt: session.broadcast_started_at,
      broadcastLastSeenAt: session.broadcast_last_seen_at,
      startupExtendedAt: session.startup_extended_at,
      endedAt: session.ended_at,
      serverNow: new Date().toISOString(),
    },
  }
}
