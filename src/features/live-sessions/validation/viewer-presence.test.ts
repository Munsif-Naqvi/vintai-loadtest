import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import {
  registerLiveSessionViewer,
  heartbeatLiveSessionViewer,
  getLiveSessionViewerCount,
  unregisterLiveSessionViewer,
} from '../actions/viewer-presence'

function makeSupabase(rpcData: unknown, rpcError: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data: rpcData, error: rpcError })
  return { rpc }
}

vi.spyOn(createClient, 'mockReset').mockImplementation(() => {})

beforeEach(() => {
  vi.spyOn(createClient, 'mockReset').mockReset()
})

describe('registerLiveSessionViewer', () => {
  it('returns the token on success', async () => {
    const supabase = makeSupabase('a-real-token')
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await registerLiveSessionViewer('session-1')

    expect(result).toBe('a-real-token')
    expect(supabase.rpc).toHaveBeenCalledWith('register_live_session_viewer', {
      p_live_session_id: 'session-1',
    })
  })

  it('returns null when the RPC reports an ineligible session (returns null itself)', async () => {
    const supabase = makeSupabase(null)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await registerLiveSessionViewer('ended-session')

    expect(result).toBeNull()
  })

  it('returns null (never throws) on an RPC error — must not interfere with playback', async () => {
    const supabase = makeSupabase(null, { message: 'connection lost' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await registerLiveSessionViewer('session-1')

    expect(result).toBeNull()
  })
})

describe('heartbeatLiveSessionViewer', () => {
  it('returns true when the RPC confirms the token is still present', async () => {
    const supabase = makeSupabase(true)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await heartbeatLiveSessionViewer('token-1', 'session-1')

    expect(result).toBe(true)
    expect(supabase.rpc).toHaveBeenCalledWith('heartbeat_live_session_viewer', {
      p_viewer_token: 'token-1',
      p_live_session_id: 'session-1',
    })
  })

  it('returns false when the RPC reports the token was not found (expired/unknown)', async () => {
    const supabase = makeSupabase(false)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await heartbeatLiveSessionViewer('stale-token', 'session-1')

    expect(result).toBe(false)
  })

  it('returns false (never throws) on an RPC error', async () => {
    const supabase = makeSupabase(null, { message: 'boom' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await heartbeatLiveSessionViewer('token-1', 'session-1')

    expect(result).toBe(false)
  })
})

describe('getLiveSessionViewerCount', () => {
  it('returns the count on success, including zero', async () => {
    const supabase = makeSupabase(0)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getLiveSessionViewerCount('session-1')

    expect(result).toBe(0)
  })

  it('returns a positive count correctly', async () => {
    const supabase = makeSupabase(8)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    const result = await getLiveSessionViewerCount('session-1')

    expect(result).toBe(8)
  })

  it('returns null (never throws, never shows an error count) on an RPC error', async () => {
    const supabase = makeSupabase(null, { message: 'boom' })
    vi.mocked(createClient).mockResolvedValue(supabase as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await getLiveSessionViewerCount('session-1')

    expect(result).toBeNull()
  })
})

describe('unregisterLiveSessionViewer', () => {
  it('calls the RPC with the given token', async () => {
    const supabase = makeSupabase(undefined)
    vi.mocked(createClient).mockResolvedValue(supabase as any)

    await unregisterLiveSessionViewer('token-1')

    expect(supabase.rpc).toHaveBeenCalledWith('unregister_live_session_viewer', {
      p_viewer_token: 'token-1',
    })
  })

  it('never throws even if the client itself throws — this runs during unmount, nothing can meaningfully surface a failure', async () => {
    vi.mocked(createClient).mockRejectedValue(new Error('client creation failed'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(unregisterLiveSessionViewer('token-1')).resolves.toBeUndefined()
  })
})