import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cloudflare/stream', () => ({ getLiveInput: vi.fn() }))

import { getLiveInput } from '../../../lib/cloudflare/stream'
import { getPublicLivePlaybackInfo } from '../queries/get-public-live-playback-info'

function makeSupabase(row: unknown, error: unknown = null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: row, error }),
        }),
      }),
    }),
  }
}

beforeEach(() => {
  vi.mocked(getLiveInput).mockReset()
})

describe('getPublicLivePlaybackInfo — viewer-facing, no ownership check', () => {
  it('resolves ready + webRtcPlaybackUrl for a Live session with no supplierId argument required', async () => {
    vi.mocked(getLiveInput).mockResolvedValue({
      ingest: { webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/uid/webRTC/play' },
    } as any)
    const supabase = makeSupabase({ status: 'Live', cloudflare_stream_id: 'cf-uid-1' })

    // Note: only sessionId is passed — no supplierId parameter exists on
    // this function at all.
    const result = await getPublicLivePlaybackInfo(supabase as any, 'session-1')

    expect(result).toEqual({
      status: 'ready',
      webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/uid/webRTC/play',
    })
  })

  it('uses the playback URL saved at go-live, without asking Cloudflare', async () => {
    const supabase = makeSupabase({
      status: 'Live',
      cloudflare_stream_id: 'cf-uid-1',
      webrtc_playback_url: 'https://customer-x.cloudflarestream.com/uid/webRTC/play',
    })

    const result = await getPublicLivePlaybackInfo(supabase as any, 'session-1')

    expect(result).toEqual({
      status: 'ready',
      webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/uid/webRTC/play',
    })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('falls back to Cloudflare for a session started before the URL was saved (NULL)', async () => {
    vi.mocked(getLiveInput).mockResolvedValue({
      ingest: { webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/uid/webRTC/play' },
    } as any)
    const supabase = makeSupabase({ status: 'Live', cloudflare_stream_id: 'cf-uid-1', webrtc_playback_url: null })

    const result = await getPublicLivePlaybackInfo(supabase as any, 'session-1')

    expect(result).toEqual({
      status: 'ready',
      webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/uid/webRTC/play',
    })
    expect(getLiveInput).toHaveBeenCalledWith('cf-uid-1')
  })

  it('a saved URL is never served once the session is no longer Live', async () => {
    const supabase = makeSupabase({
      status: 'Ended',
      cloudflare_stream_id: 'cf-uid-1',
      webrtc_playback_url: 'https://customer-x.cloudflarestream.com/uid/webRTC/play',
    })

    const result = await getPublicLivePlaybackInfo(supabase as any, 'session-1')

    expect(result).toEqual({ status: 'ended' })
  })

  it('returns ended for a non-Live session', async () => {
    const supabase = makeSupabase({ status: 'Ended', cloudflare_stream_id: 'cf-uid-1' })

    const result = await getPublicLivePlaybackInfo(supabase as any, 'session-1')

    expect(result).toEqual({ status: 'ended' })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('returns not_found for a nonexistent/inaccessible session', async () => {
    const supabase = makeSupabase(null, { message: 'not found' })

    const result = await getPublicLivePlaybackInfo(supabase as any, 'nonexistent')

    expect(result).toEqual({ status: 'not_found' })
  })

  it('returns no_stream_id when the session has no cloudflare_stream_id', async () => {
    const supabase = makeSupabase({ status: 'Live', cloudflare_stream_id: null })

    const result = await getPublicLivePlaybackInfo(supabase as any, 'session-1')

    expect(result).toEqual({ status: 'no_stream_id' })
  })

  it('returns cloudflare_error on a Cloudflare lookup failure', async () => {
    vi.mocked(getLiveInput).mockRejectedValue(new Error('cloudflare unreachable'))
    const supabase = makeSupabase({ status: 'Live', cloudflare_stream_id: 'cf-uid-1' })

    const result = await getPublicLivePlaybackInfo(supabase as any, 'session-1')

    expect(result).toEqual({ status: 'cloudflare_error' })
  })
})