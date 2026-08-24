'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { deleteLiveInput } from '@/lib/cloudflare/stream'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'

export type ExpireLiveSessionResult = { expired: boolean }

// Called by LiveSessionCountdown when its local timer reaches the
// deadline — but this is informational-timer-triggered, not
// informational-timer-authoritative. expire_overdue_live_sessions()
// re-checks started_at + 60 minutes against the SERVER's own clock
// before doing anything; if the browser's clock is wrong (skewed,
// manipulated, whatever), this simply returns expired: false and
// changes nothing; server time remains the only authority. Same
// reasoning applies to the reverse case — the cron sweep
// (expire-overdue-live-sessions, every 30s) can independently reach the
// same session first; whichever caller's UPDATE actually matches the
// row (see the RPC's own atomicity comment) is the one that performs
// the cascade below, and the other safely does nothing.
//
// Mirrors endLiveSession.ts's cascade exactly: RPC first (authoritative
// DB state), then Realtime Broadcast to already-connected viewers, then
// best-effort Cloudflare cleanup — same ordering, same non-fatal
// handling of the broadcast/Cloudflare steps, since the DB is correct
// regardless of what happens after it. No role/verification check here,
// unlike endLiveSession — see the RPC's own comment for why that's
// deliberate and safe (this can only ever act on a session that is
// genuinely already past its own deadline; naming any other session_id
// enforces a rule that was already due, nothing more).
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