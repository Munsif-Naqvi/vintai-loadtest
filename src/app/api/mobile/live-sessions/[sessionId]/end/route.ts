import { getBearerContext } from '@/lib/supabase/bearer'
import { endLiveSessionCore } from '@/features/live-sessions/server/end-live-session-core'
import { errorFromMessage, mobileJson, PROFILE_ERRORS, readId, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #7 End a session through the core: the RPC, then the session_ended
// viewer broadcast, then Cloudflare cleanup. Mobile never calls
// end_live_session directly. A cleanup failure is a warning, not an error.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  // Missing, not owned, or not Live: one message, never which.
  [/^This live session could not be ended\. It may not exist/, 'not_found'],
  ['This live session could not be ended.', 'internal'],
]

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await endLiveSessionCore(auth.ctx, id.id)

  if (!result.success) return errorFromMessage(result.error, ERRORS, 'internal')

  return mobileJson(
    result.cloudflareCleanupWarning
      ? { ended: true, cloudflareCleanupWarning: result.cloudflareCleanupWarning }
      : { ended: true }
  )
}
