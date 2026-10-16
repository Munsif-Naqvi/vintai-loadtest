import { createServiceRoleClient } from '@/lib/supabase/service-role'

// Shared publisher for the private 'live-session:{id}' channel.
//
// Server-only, and published with the service role: realtime.messages
// has no client INSERT policy, so no browser (not even the session's own
// supplier) can publish on this channel. That is what stops a supplier
// forging a 'grading_result' for their own item. Callers must establish
// ownership (or, for expiry, that the transition really happened) before
// publishing.
export async function publishToLiveSessionChannel(
  liveSessionId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const supabase = createServiceRoleClient()

  // private: true is required for the realtime.messages RLS policies
  // (viewer subscribe) to apply to this channel.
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
