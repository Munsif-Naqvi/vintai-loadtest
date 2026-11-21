import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteLiveInput } from '@/lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// Overdue expiry shared by the web action and the mobile route. No role or
// ownership check on purpose: expire_overdue_live_sessions() only expires a
// session already past a deadline by the DB clock, so a wrong clock or
// caller changes nothing. Whichever call (or the cron sweep) matches runs
// the cascade: RPC, viewer broadcast, best-effort Cloudflare cleanup;
// failures in the last two are logged.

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

  refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(sessionId))
  return { expired: true }
}
