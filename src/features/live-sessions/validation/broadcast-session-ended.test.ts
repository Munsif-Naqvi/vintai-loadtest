import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('../../../lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { createClient } from '../../../lib/supabase/server'
import { broadcastSessionEnded } from '../realtime/broadcast-session-ended'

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
  const supabase = {
    channel: vi.fn(() => channel),
    removeChannel,
  }
  return { supabase, channel, send, removeChannel }
}

beforeEach(() => {
  vi.mocked(createServiceRoleClient).mockReset()
  vi.mocked(createClient).mockReset()
})

describe('broadcastSessionEnded', () => {
  it('publishes a session_ended event on the correct session-scoped private channel', async () => {
    const { supabase, send } = makeSupabaseWithChannel()
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    await broadcastSessionEnded('session-1')

    expect(supabase.channel).toHaveBeenCalledWith('live-session:session-1', {
      config: { private: true },
    })
    expect(send).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'session_ended',
      payload: { liveSessionId: 'session-1' },
    })
  })

  it('publishes with the service role, never the signed-in user (clients have no realtime.messages INSERT policy)', async () => {
    const { supabase } = makeSupabaseWithChannel()
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    await broadcastSessionEnded('session-1')

    expect(createServiceRoleClient).toHaveBeenCalled()
    expect(createClient).not.toHaveBeenCalled()
  })

  it('cleans up the channel even if subscribe fails, and throws rather than silently succeeding', async () => {
    const { supabase, send, removeChannel } = makeSupabaseWithChannel('CHANNEL_ERROR')
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    await expect(broadcastSessionEnded('session-1')).rejects.toThrow()

    expect(send).not.toHaveBeenCalled()
    expect(removeChannel).toHaveBeenCalled()
  })
})
