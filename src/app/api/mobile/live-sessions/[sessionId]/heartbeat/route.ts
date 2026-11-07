import { getBearerContext } from '@/lib/supabase/bearer'
import { recordBroadcastHeartbeat } from '@/features/live-sessions/server/record-heartbeat-core'
import { mobileJson, readId } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #4 Broadcast heartbeat. Same bodies as the web heartbeat route: the
// client reads `active` (false = the session is over; stop, never resume)
// and `recorded`. The client sends one only while foregrounded, connected
// and actually sending frames (docs/mobile/native-integrations.md § B).
export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await recordBroadcastHeartbeat(auth.ctx, id.id)

  if (result.status === 'unavailable') {
    // Transient: keep trying; the recovery window covers a short outage.
    return mobileJson({ active: true, recorded: false }, 503)
  }

  if (result.status === 'inactive') {
    return mobileJson({ active: false }, 409)
  }

  return mobileJson({
    active: true,
    recorded: true,
    broadcastStartedAt: result.broadcastStartedAt,
    broadcastLastSeenAt: result.broadcastLastSeenAt,
    serverNow: result.serverNow,
  })
}
