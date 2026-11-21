import type { SupabaseClient } from '@supabase/supabase-js'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { deleteLiveInput } from '@/lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import type { EndLiveSessionResult } from '../types'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

// End-session logic shared by the web action and the mobile route.
// end_live_session() ends the session and active presentation atomically
// (owner, Verified, Live). Then viewers are notified and the Cloudflare
// input deleted; neither can undo Ended, and a cleanup failure is a
// warning. Mobile must use this, not the RPC.
export async function endLiveSessionCore(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  sessionId: string
): Promise<EndLiveSessionResult> {
  const { supabase, user } = ctx

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can end live sessions.' }
  }

  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before ending a live session.',
    }
  }

  // Ownership, status and the active presentation: atomic in the RPC.
  const { data, error } = await supabase.rpc('end_live_session', {
    p_live_session_id: sessionId,
  })

  if (error) {
    return { success: false, error: 'This live session could not be ended.' }
  }

  const ended = Array.isArray(data) ? data[0]?.ended : false

  if (!ended) {
    // Missing, not owned, or not Live: one message, no leaking which.
    return {
      success: false,
      error:
        'This live session could not be ended. It may not exist, may not belong to you, or may not currently be live.',
    }
  }

  // Notify viewers (see broadcast-session-ended.ts). Non-fatal, but logged.
  try {
    await broadcastSessionEnded(sessionId)
  } catch (error) {
    console.error(`Failed to broadcast session-ended for session ${sessionId}:`, error)
  }

  // Ended regardless of what follows. Sessions without a
  // cloudflare_stream_id skip cleanup.
  let cloudflareCleanupWarning: string | undefined

  const { data: session } = await supabase
    .from('live_sessions')
    .select('cloudflare_stream_id')
    .eq('id', sessionId)
    .eq('supplier_id', user.id)
    .single()

  const cloudflareStreamId = session?.cloudflare_stream_id as string | null | undefined

  if (cloudflareStreamId) {
    try {
      await deleteLiveInput(cloudflareStreamId)
    } catch {
      cloudflareCleanupWarning =
        'The session ended, but the live broadcast could not be fully stopped on the streaming provider. It may need manual cleanup.'
      console.error(
        `Failed to delete Cloudflare live input ${cloudflareStreamId} while ending session ${sessionId}.`
      )
    }
  }

  refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(sessionId))
  return { success: true, cloudflareCleanupWarning }
}
