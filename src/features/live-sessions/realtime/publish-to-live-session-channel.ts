import type { SupabaseClient } from '@supabase/supabase-js'

// Shared publisher for the private 'live-session:{id}' channel. The
// realtime.messages RLS policy checks topic + ownership, not event
// name, so it covers every event sent here.
export async function publishToLiveSessionChannel(
  supabase: SupabaseClient,
  liveSessionId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  // The server client's Realtime socket doesn't carry the user's token
  // automatically; without this, auth.uid() is null in the RLS policy and
  // the publish is silently rejected.
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (session?.access_token) {
    supabase.realtime.setAuth(session.access_token)
  }

  // private: true is required for the realtime.messages RLS policies to apply.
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