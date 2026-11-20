import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { GradingJobResult } from '../types'

const room = vi.hoisted(() => ({ publishGradingToRoom: vi.fn() }))
vi.mock('@/features/live-sessions/realtime/live-room', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/live-sessions/realtime/live-room')>()),
  publishGradingToRoom: room.publishGradingToRoom,
}))

import { broadcastGradingResult } from '../realtime/broadcast-grading-result'

const RESULT = { status: 'Completed', observed_grade: 'A', verification_result: 'Match' } as unknown as GradingJobResult

beforeEach(() => {
  room.publishGradingToRoom.mockReset()
})

describe('broadcastGradingResult', () => {
  it('sends the result to the session\'s live room, naming its presentation and job', async () => {
    await broadcastGradingResult('session-1', 'pres-1', 'job-1', RESULT)

    expect(room.publishGradingToRoom).toHaveBeenCalledWith('session-1', {
      status: 'result',
      presentationId: 'pres-1',
      gradingJobId: 'job-1',
      result: RESULT,
    })
  })

  it('never throws: the result is already saved (failure logged)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    room.publishGradingToRoom.mockImplementation(async () => {
      throw new Error('room unreachable')
    })

    // Resolves (an awaited throw would fail this test).
    await broadcastGradingResult('session-1', 'pres-1', 'job-1', RESULT)
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})
