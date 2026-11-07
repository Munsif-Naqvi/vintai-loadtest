import { getBearerContext } from '@/lib/supabase/bearer'
import { getBroadcastConnectionCore } from '@/features/live-sessions/server/broadcast-connection-core'
import { errorFromMessage, mobileJson, PROFILE_ERRORS, readId, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #3 WHIP publish URL, for the first connect and every reconnect. A POST
// so nothing caches it. The URL is a publish credential: verified owner
// of a Live session only, never logged.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  ['This live session does not exist, does not belong to you, or is not currently live.', 'not_found'],
  ['This live session has no associated broadcast.', 'conflict'],
  ['Browser broadcasting is not available for this session.', 'upstream'],
  ['Broadcast connection details could not be retrieved right now. Please try again.', 'upstream'],
]

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await getBroadcastConnectionCore(auth.ctx, id.id)

  if (!result.success) return errorFromMessage(result.error, ERRORS, 'internal')

  return mobileJson({ whipUrl: result.webRtcPublishUrl })
}
