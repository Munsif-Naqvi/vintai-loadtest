import { createClient } from '@/lib/supabase/server'
import type { GradingJobResult } from '../types'

// Uses Supabase Realtime's Broadcast feature, not Postgres Changes
// (postgres_changes). This is a deliberate architectural choice, not a
// stylistic one: grading_jobs has only grading_jobs_select_own (no
// public-read branch — confirmed by inspecting the existing RLS
// migrations before writing this). Realtime's postgres_changes replication
// respects table RLS for the subscribing client, so a reseller/viewer
// (who is not the owning supplier) could never receive postgres_changes
// events for grading_jobs without granting them table-level SELECT
// access — which would mean changing the locked RLS/security model, and
// likely exposing every grading job's full detail, not just completed
// results for the presentation they're currently watching.
//
// Broadcast sidesteps this entirely: it is a pub/sub channel, not a
// database-replication stream, so it requires no SELECT permission on
// grading_jobs at all. This is still "existing Supabase Realtime
// infrastructure" (Broadcast is a first-class part of the same Realtime
// product as postgres_changes and Presence) — not a custom WebSocket or
// a different realtime provider.
//
// The channel is scoped per live session, not per grading job, since
// that's what a viewer's page already knows before any grading job
// exists. The payload includes presentationId explicitly so a receiver
// can verify the result belongs to whatever presentation they're
// currently watching before displaying it — see the viewer-side
// subscription hook for that check.
export async function broadcastGradingResult(
  liveSessionId: string,
  presentationId: string,
  gradingJobId: string,
  result: GradingJobResult
): Promise<void> {
  const supabase = await createClient()

  // Required for the new Realtime Authorization RLS policy to see this
  // caller as authenticated at all. @supabase/ssr's server client is
  // built around per-request REST calls using cookie-derived tokens —
  // its underlying Realtime WebSocket connection does not automatically
  // carry the user's access token the way a browser client's persistent
  // session does. Without this, auth.uid() inside the INSERT policy's
  // with-check resolves to nothing, and the publish below is silently
  // rejected by RLS (silent because the caller in
  // capture-grading-job-media.ts deliberately swallows this function's
  // errors, so nothing appeared broken anywhere despite the broadcast
  // never actually reaching viewers).
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (session?.access_token) {
    supabase.realtime.setAuth(session.access_token)
  }

  // { private: true } is required for the Realtime Authorization RLS
  // policies (see the accompanying migration) to be consulted at all —
  // without it, this channel would remain open pub/sub regardless of
  // what policies exist on realtime.messages. This is the fix for the
  // security review's core finding: an unrelated client could otherwise
  // forge a 'grading_result' broadcast on this exact channel name.
  const channel = supabase.channel(`live-session:${liveSessionId}`, {
    config: { private: true },
  })

  try {
    await new Promise<void>((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          resolve()
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          reject(new Error(`Realtime channel subscribe failed: ${status}`))
        }
      })
    })

    await channel.send({
      type: 'broadcast',
      event: 'grading_result',
      payload: { presentationId, gradingJobId, result },
    })
  } finally {
    await supabase.removeChannel(channel)
  }
}