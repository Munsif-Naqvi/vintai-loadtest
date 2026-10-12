'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { deleteLiveInput } from '@/lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'

export type ExpireLiveSessionResult = { expired: boolean }

// Triggered by LiveSessionCountdown's local timer, but the RPC re-checks
// the deadline against server time, so a wrong client clock changes
// nothing. The cron sweep may get there first; only the caller whose
// UPDATE matches runs the cascade below.
//
// Same cascade as endLiveSession: RPC, then viewer broadcast, then
// best-effort Cloudflare cleanup. No role check: it can only expire a
// session that's already past its deadline (see the RPC).
export async function expireLiveSessionIfDue(sessionId: string): Promise<ExpireLiveSessionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { expired: false }
  }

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

  revalidatePath('/supplier/live-sessions')
  revalidatePath(`/supplier/live-sessions/${sessionId}/present`)

  return { expired: true }
}