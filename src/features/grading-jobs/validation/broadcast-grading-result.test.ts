import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))

import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { broadcastGradingResult } from '../realtime/broadcast-grading-result'

function makeSupabaseWithChannel(subscribeStatus: string = 'SUBSCRIBED') {
  const send = vi.fn().mockResolvedValue('ok')
  const channel = {
    subscribe: vi.fn((callback: (status: string) => void) => {
      callback(subscribeStatus)
      return channel
    }),
    send,
  }
  const removeChannel = vi.fn().mockResolvedValue(undefined)
  const supabase = { channel: vi.fn(() => channel), removeChannel }
  return { supabase, channel, send, removeChannel }
}

beforeEach(() => {
  vi.mocked(createServiceRoleClient).mockReset()
})

describe('broadcastGradingResult (regression check after refactor to shared publish helper)', () => {
  it('sends the correct event/payload on the session-scoped channel, then cleans up', async () => {
    const { supabase, channel, send, removeChannel } = makeSupabaseWithChannel()
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const result = { status: 'Completed', observed_grade: 'A' } as any

    await broadcastGradingResult('session-1', 'presentation-A', 'job-1', result)

    expect(supabase.channel).toHaveBeenCalledWith('live-session:session-1', {
      config: { private: true },
    })
    expect(send).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'grading_result',
      payload: { presentationId: 'presentation-A', gradingJobId: 'job-1', result },
    })
    expect(removeChannel).toHaveBeenCalledWith(channel)
  })

  it('throws if the channel subscribe fails, but still cleans up', async () => {
    const { supabase, send, removeChannel } = makeSupabaseWithChannel('CHANNEL_ERROR')
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    await expect(
      broadcastGradingResult('session-1', 'presentation-A', 'job-1', {} as any)
    ).rejects.toThrow()

    expect(send).not.toHaveBeenCalled()
    expect(removeChannel).toHaveBeenCalled()
  })
})