import { getBearerContext } from '@/lib/supabase/bearer'
import { cancelGradingJobCore } from '@/features/grading-jobs/server/cancel-grading-core'
import { errorFromMessage, mobileError, mobileJson, PROFILE_ERRORS, readId, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #12 Cancel a Pending/Processing grading job through the core, so viewers
// get the Cancelled result. cancel_grading_job() never overwrites a job
// that already finished.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  // The core reports the RPC's other refusals (including a job that isn't
  // the caller's) and transient failures as one retryable message.
  ['Grading could not be cancelled. Please try again.', 'internal'],
]

export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'jobId')
  if (!id.ok) return id.response

  const result = await cancelGradingJobCore(auth.ctx, id.id)

  if (result.success) return mobileJson({ success: true })

  if (result.alreadyFinished) {
    return mobileError('conflict', result.error, { alreadyFinished: true })
  }

  return errorFromMessage(result.error, ERRORS, 'internal')
}
