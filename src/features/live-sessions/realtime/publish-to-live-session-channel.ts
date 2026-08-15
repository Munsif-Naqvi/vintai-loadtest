import type { SupabaseClient } from '@supabase/supabase-js'

// Shared by broadcastGradingResult (grading-jobs feature) and
// broadcastSessionEnded (this feature) — both publish to the same
// 'live-session:{id}' private channel, authorized by the same
// Realtime Authorization RLS policy on realtime.messages (see the
// 2026-08-16 security-review migration): that policy checks topic +
// caller ownership only, not event name, so it already covers any event
// published on this channel, including this one — no additional RLS was
// needed for this milestone.
export async function publishToLiveSessionChannel(
  supabase: SupabaseClient,
  liveSessionId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  // Required for the Realtime Authorization RLS policy to see this
  // caller as authenticated at all. @supabase/ssr's server client is
  // built around per-request REST calls using cookie-derived tokens —
  // its underlying Realtime WebSocket connection does not automatically
  // carry the user's access token the way a browser client's persistent
  // session does. Without this, auth.uid() inside the INSERT policy's
  // with-check resolves to nothing, and the publish below is silently
  // rejected by RLS. Confirmed necessary via live testing (2026-08-16).
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (session?.access_token) {
    supabase.realtime.setAuth(session.access_token)
  }

  // { private: true } is required for the Realtime Authorization RLS
  // policies to be consulted at all — without it, this channel remains
  // open pub/sub regardless of what policies exist on realtime.messages.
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

    await channel.send({ type: 'broadcast', event, payload })
  } finally {
    await supabase.removeChannel(channel)
  }
}