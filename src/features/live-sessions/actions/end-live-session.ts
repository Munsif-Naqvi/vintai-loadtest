'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { deleteLiveInput } from '@/lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'
import type { EndLiveSessionResult } from '../types'

// Bound with sessionId via .bind(null, sessionId) at the call site.
//
// end_live_session() ends the session and any active presentation
// atomically. Cloudflare cleanup runs only after that; its failure is
// returned as a warning and never undoes the Ended state.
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

  // Ownership, status and closing the active presentation are handled
  // atomically in end_live_session().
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

  revalidatePath('/supplier/live-sessions')

  return { success: true, cloudflareCleanupWarning }
}