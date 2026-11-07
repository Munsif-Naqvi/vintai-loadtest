import { getBearerContext } from '@/lib/supabase/bearer'
import { startGradingJobCore } from '@/features/live-sessions/server/start-grading-core'
import { errorFromMessage, mobileJson, PROFILE_ERRORS, readId, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #10 Start AI grading on the session's active presentation, through the
// core so viewers get grading_started. create_grading_job() enforces
// ownership, Live, the 60-minute cap and one active job per presentation.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  ['No listing is currently being presented.', 'conflict'],
  ['A grading inspection is already in progress for this item.', 'conflict'],
  // The RPC refused: not the caller's session, not Live, past the cap, or
  // no active presentation. One message, never which.
  [/^Grading could not be started\. The session may not be live/, 'conflict'],
  ['Grading could not be started.', 'internal'],
]

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await startGradingJobCore(auth.ctx, id.id)

  if (!result.success) return errorFromMessage(result.error, ERRORS, 'internal')

  return mobileJson({ gradingJobId: result.gradingJobId, presentationId: result.presentationId }, 201)
}
