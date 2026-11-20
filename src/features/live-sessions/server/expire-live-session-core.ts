import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteLiveInput } from '@/lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Shared overdue-expiry logic for the web Server Action
// (actions/expire-live-session.ts) and the planned mobile route. The
// caller authenticates first and passes a client acting as that user
// (cookie or Bearer).
//
// No role or ownership check, on purpose: expire_overdue_live_sessions()
// (SECURITY DEFINER) only expires a Live session that is already past a
// deadline by the database clock (startup window, 60 minutes, or the
// 105-second heartbeat gap), so a wrong client clock or another caller
// changes nothing. The cron sweep may get there first; only the call
// whose UPDATE matches runs the cascade below.
//
// Same cascade as ending a session: RPC, then viewer broadcast, then
// best-effort Cloudflare cleanup. Neither of the last two can undo the
// Expired state; their failures are logged.

export type ExpireLiveSessionResult = { expired: boolean }

export async function expireLiveSessionCore(
  ctx: { supabase: SupabaseClient },
  sessionId: string
): Promise<ExpireLiveSessionResult> {
  const { supabase } = ctx

  const { data, error } = await supabase.rpc('expire_overdue_live_sessions', {
    p_live_session_id: sessionId,
  })

  if (error) {
    console.error('expireLiveSessionIfDue: RPC failed:', error)
    return { expired: false }
  }

  const wasExpired = Array.isArray(data) && data.length > 0

  if (!wasExpired) {
    return { expired: false }
  }

  try {
    await broadcastSessionEnded(sessionId)
  } catch (broadcastError) {
    console.error(`Failed to broadcast session-ended for expired session ${sessionId}:`, broadcastError)
  }

  const { data: session } = await supabase
    .from('live_sessions')
    .select('cloudflare_stream_id')
    .eq('id', sessionId)
    .single()

  const cloudflareStreamId = session?.cloudflare_stream_id as string | null | undefined

  if (cloudflareStreamId) {
    try {
      await deleteLiveInput(cloudflareStreamId)
    } catch {
      console.error(
        `Failed to delete Cloudflare live input ${cloudflareStreamId} while auto-expiring session ${sessionId}.`
      )
    }
  }

  // Live and upcoming lists on the cached browsing pages changed.
  refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(sessionId))
  return { expired: true }
}
