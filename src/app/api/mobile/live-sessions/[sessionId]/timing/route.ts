import { getBearerContext } from '@/lib/supabase/bearer'
import { getLiveSessionTiming } from '@/features/live-sessions/server/session-timing-core'
import { mobileError, mobileJson, readId } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #6 Lifecycle timestamps and the server clock for the owner's workspace
// (on open and after a relaunch). Only the timing fields, never the row.
export async function GET(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await getLiveSessionTiming(auth.ctx, id.id)

  if (!result.ok) {
    return mobileError('not_found', 'This live session does not exist, or does not belong to you.')
  }

  const { timing } = result

  return mobileJson({
    status: timing.status,
    startedAt: timing.startedAt,
    broadcastStartedAt: timing.broadcastStartedAt,
    broadcastLastSeenAt: timing.broadcastLastSeenAt,
    startupExtendedAt: timing.startupExtendedAt,
    endedAt: timing.endedAt,
    serverNow: timing.serverNow,
  })
}
