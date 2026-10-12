import { createClient } from '@/lib/supabase/server'
import { publishToLiveSessionChannel } from '@/features/live-sessions/realtime/publish-to-live-session-channel'
import type { GradingJobResult } from '../types'

// Broadcast, not postgres_changes: postgres_changes respects table RLS,
// and grading_jobs is only readable by its owner. Granting viewers SELECT
// would expose every job's full detail. Broadcast needs no table access.
//
// Scoped per live session (what the viewer's page already knows). The
// payload carries presentationId so receivers can drop results for
// another presentation.
export async function broadcastGradingResult(
  liveSessionId: string,
  presentationId: string,
  gradingJobId: string,
  result: GradingJobResult
): Promise<void> {
  const supabase = await createClient()
  await publishToLiveSessionChannel(supabase, liveSessionId, 'grading_result', {
    presentationId,
    gradingJobId,
    result,
  })
}