import { getBearerContext } from '@/lib/supabase/bearer'
import { startLiveSessionCore } from '@/features/live-sessions/server/start-live-session-core'
import { errorFromMessage, mobileJson, PROFILE_ERRORS, readId, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #2 Start a scheduled session. Returns only the session id: never the
// RTMP ingest credentials the core also returns.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  ['You need at least one published listing before you can go live.', 'forbidden'],
  ['This live session does not exist, or does not belong to you.', 'not_found'],
  [/^This live session is not Scheduled \(current status: /, 'conflict'],
  ['This live session is outside its 12-hour start window.', 'conflict'],
  [/^This live session could not be started\./, 'conflict'],
  ['The live broadcast could not be created. Please try again.', 'upstream'],
]

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await startLiveSessionCore(auth.ctx, id.id)

  if (!result.success) return errorFromMessage(result.error, ERRORS, 'internal')

  return mobileJson({ sessionId: result.sessionId })
}
