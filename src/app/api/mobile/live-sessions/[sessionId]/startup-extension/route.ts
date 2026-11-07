import { getBearerContext } from '@/lib/supabase/bearer'
import { extendStartup, type StartupTimingState } from '@/features/live-sessions/server/extend-startup-core'
import { mobileError, mobileJson, readId } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #5 The one-time startup extension. Refusals return the authoritative
// state (with serverNow) so the app can show the real deadline.
const serializeState = (state: StartupTimingState) => ({
  status: state.status,
  startedAt: state.startedAt,
  broadcastStartedAt: state.broadcastStartedAt,
  startupExtendedAt: state.startupExtendedAt,
  serverNow: state.serverNow,
})

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await extendStartup(auth.ctx, id.id)

  if (result.success) {
    return mobileJson({ success: true, state: serializeState(result.state) })
  }

  switch (result.reason) {
    case 'unauthorized':
      // No state: the profile check failed, or the session isn't the
      // caller's (or doesn't exist).
      return result.error.startsWith('Only verified suppliers')
        ? mobileError('forbidden', result.error)
        : mobileError('not_found', result.error)
    case 'error':
      return mobileError('internal', result.error)
    default:
      // already_extended, broadcasting, expired, not_live.
      return mobileJson(
        {
          error: { code: 'conflict', message: result.error },
          success: false,
          reason: result.reason,
          state: result.state ? serializeState(result.state) : null,
        },
        409
      )
  }
}
