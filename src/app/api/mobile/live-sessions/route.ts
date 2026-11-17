import { getBearerContext } from '@/lib/supabase/bearer'
import { goLiveNowCore } from '@/features/live-sessions/server/go-live-now-core'
import { errorFromMessage, mobileJson, PROFILE_ERRORS, readJsonObject, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #1 Go live now (docs/mobile/api-contract.md). Returns only the new
// session id: never the RTMP ingest credentials the core also returns.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  ['You need at least one published listing before you can go live.', 'forbidden'],
  ['The live broadcast could not be created. Please try again.', 'upstream'],
  ['The live session could not be created.', 'internal'],
]

export async function POST(request: Request) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const body = await readJsonObject(request)
  if (!body.ok) return body.response

  const result = await goLiveNowCore(auth.ctx, { title: body.body.title })

  // Unlisted failures are the title's validation messages.
  if (!result.success) return errorFromMessage(result.error, ERRORS, 'invalid')

  return mobileJson({ sessionId: result.sessionId }, 201)
}
