'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { deleteLiveInput } from '@/lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import type { EndLiveSessionResult } from '../types'

// Mirrors startLiveSession.ts's structure. Bound with the target
// sessionId via .bind(null, sessionId) at the call site.
//
// The DB transition (Live -> Ended, and closing any active Presentation)
// happens first via the existing end_live_session() RPC, unchanged. Only
// after that succeeds does this action attempt to stop the associated
// Cloudflare live input — Cloudflare and Postgres cannot share a
// transaction, and the DB state is authoritative for the rest of the
// application, so a Cloudflare-side cleanup failure does not undo or
// hide the fact that the session is correctly Ended; it's surfaced as a
// warning instead of silently swallowed.
export async function endLiveSession(
  sessionId: string,
  _previousState: EndLiveSessionResult | null,
  _formData: FormData
): Promise<EndLiveSessionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to end a live session.' }
  }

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

  // Ownership, current status, AND closing any active Presentation are
  // all handled atomically inside this one function call — see
  // end_live_session() in the migrations. Unchanged by this milestone.
  const { data, error } = await supabase.rpc('end_live_session', {
    p_live_session_id: sessionId,
  })

  if (error) {
    return { success: false, error: 'This live session could not be ended.' }
  }

  const ended = Array.isArray(data) ? data[0]?.ended : false

  if (!ended) {
    // Covers: session doesn't exist, belongs to another supplier, or
    // isn't currently Live — all collapse to one message rather than
    // leaking which case it was.
    return {
      success: false,
      error:
        'This live session could not be ended. It may not exist, may not belong to you, or may not currently be live.',
    }
  }

  // Notify any viewers currently watching, via Realtime Broadcast
  // (Milestone E) — see broadcast-session-ended.ts for why Broadcast
  // rather than postgres_changes here specifically. Non-fatal and
  // logged rather than silently swallowed, matching the lesson learned
  // from the equivalent grading-result broadcast (an unlogged failure
  // there was invisible for a full test cycle).
  try {
    await broadcastSessionEnded(sessionId)
  } catch (error) {
    console.error(`Failed to broadcast session-ended for session ${sessionId}:`, error)
  }

  // The session is now authoritatively Ended in the database regardless
  // of what happens below. Fetch cloudflare_stream_id (owner-scoped read
  // — live_sessions_select_own covers this regardless of status) to
  // attempt Cloudflare-side cleanup. A session that went Live before
  // this milestone existed will have cloudflare_stream_id = null, which
  // is handled as a no-op, not an error.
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
      // Deliberately not escalated further in this milestone (no
      // retry/queue infra). The session is correctly Ended regardless;
      // this is reported, not hidden, but does not block success.
      cloudflareCleanupWarning =
        'The session ended, but the live broadcast could not be fully stopped on the streaming provider. It may need manual cleanup.'
      console.error(
        `Failed to delete Cloudflare live input ${cloudflareStreamId} while ending session ${sessionId}.`
      )
    }
  }

  revalidatePath('/supplier/live-sessions')

  return { success: true, cloudflareCleanupWarning }
}