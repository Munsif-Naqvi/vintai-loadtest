import type { GradingJobResult } from '../types'
import { publishGradingToRoom, safely } from '@/features/live-sessions/realtime/live-room'

// Callers must have verified ownership of the grading job first.
//
// Sent through the session's live room, which only the app can publish to
// (shared secret), so a supplier can't forge a result for their own item.
// grading_jobs itself stays readable by its owner only: viewers get just
// this result. The payload carries presentationId so the watch page drops
// results for another presentation. Never throws.
export async function broadcastGradingResult(
  liveSessionId: string,
  presentationId: string,
  gradingJobId: string,
  result: GradingJobResult
): Promise<void> {
  await safely('grading result', liveSessionId, () =>
    publishGradingToRoom(liveSessionId, { status: 'result', presentationId, gradingJobId, result })
  )
}
