import { describe, it, expect, vi, beforeEach } from 'vitest'

const room = vi.hoisted(() => ({ publishSessionEndedToRoom: vi.fn() }))
vi.mock('../realtime/live-room', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../realtime/live-room')>()),
  publishSessionEndedToRoom: room.publishSessionEndedToRoom,
}))

import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'

beforeEach(() => {
  room.publishSessionEndedToRoom.mockReset()
})

describe('broadcastSessionEnded', () => {
  it("tells the session's live room the session ended", async () => {
    await broadcastSessionEnded('session-1')
    expect(room.publishSessionEndedToRoom).toHaveBeenCalledWith('session-1')
  })

  it('never throws: the session has already ended in the database (failure logged)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    room.publishSessionEndedToRoom.mockImplementation(async () => {
      throw new Error('room unreachable')
    })

    // Resolves (an awaited throw would fail this test).
    await broadcastSessionEnded('session-1')
    expect(error).toHaveBeenCalledWith('Live room: could not publish session ended for session session-1:', expect.any(Error))
    error.mockRestore()
  })
})
