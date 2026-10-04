import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../lib/supabase/server', () => ({ createClient: vi.fn() }))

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
  const realtime = { setAuth: vi.fn() }
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'token-123' } } }),
  }
  const supabase = {
    channel: vi.fn(() => channel),
    removeChannel,
    realtime,
    auth,
  }
  return { supabase, channel, send, removeChannel, realtime, auth }
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
})

describe('broadcastSessionEnded', () => {
  it('publishes a session_ended event on the correct session-scoped private channel', async () => {
    const { supabase, channel, send } = makeSupabaseWithChannel()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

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

  it('propagates the authenticated session to Realtime before publishing (required for the RLS INSERT policy to see this caller as authenticated)', async () => {
    const { supabase, realtime, auth } = makeSupabaseWithChannel()
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await broadcastSessionEnded('session-1')

    expect(auth.getSession).toHaveBeenCalled()
    expect(realtime.setAuth).toHaveBeenCalledWith('token-123')
  })

  it('cleans up the channel even if subscribe fails, and throws rather than silently succeeding', async () => {
    const { supabase, send, removeChannel } = makeSupabaseWithChannel('CHANNEL_ERROR')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await expect(broadcastSessionEnded('session-1')).rejects.toThrow()

    expect(send).not.toHaveBeenCalled()
    expect(removeChannel).toHaveBeenCalled()
  })

  it('does not call realtime.setAuth when there is no active session (e.g. an already-expired cookie)', async () => {
    const { supabase, realtime, auth } = makeSupabaseWithChannel()
    auth.getSession.mockResolvedValue({ data: { session: null } })
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await broadcastSessionEnded('session-1')

    expect(realtime.setAuth).not.toHaveBeenCalled()
  })
})