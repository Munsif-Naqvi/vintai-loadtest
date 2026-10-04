import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cloudflare/stream', () => ({ getLiveInput: vi.fn() }))

import { getLiveInput } from '../../../lib/cloudflare/stream'
import { getLivePlaybackInfo } from '../queries/get-live-playback-info'

function makeSupabase(selectResult: { data: unknown; error: unknown }) {
  const chain: any = {
    eq: () => chain,
    single: () => Promise.resolve(selectResult),
  }
  return { from: () => ({ select: () => chain }) }
}

beforeEach(() => {
  vi.mocked(getLiveInput).mockReset()
})

describe('getLivePlaybackInfo', () => {
  it('successful resolution: Live session with a valid cloudflare_stream_id returns ready + webRtcPlaybackUrl', async () => {
    vi.mocked(getLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: {
        rtmpsUrl: '',
        rtmpsStreamKey: '',
        rtmpUrl: '',
        rtmpStreamKey: '',
        webRtcPublishUrl: '',
        hlsManifestUrl: 'https://customer-x.cloudflarestream.com/cf-uid-1/manifest/video.m3u8',
        webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/cf-uid-1/webRTC/play',
      },
    } as any)

    const supabase = makeSupabase({
      data: { status: 'Live', cloudflare_stream_id: 'cf-uid-1' },
      error: null,
    })

    const result = await getLivePlaybackInfo(supabase as any, 'session-1', 'supplier-1')

    expect(result).toEqual({
      status: 'ready',
      webRtcPlaybackUrl: 'https://customer-x.cloudflarestream.com/cf-uid-1/webRTC/play',
    })
    expect(getLiveInput).toHaveBeenCalledWith('cf-uid-1')
  })

  it('returns cloudflare_error when the resolved ingest has no WHEP playback URL', async () => {
    vi.mocked(getLiveInput).mockResolvedValue({
      uid: 'cf-uid-1',
      ingest: {
        rtmpsUrl: '',
        rtmpsStreamKey: '',
        rtmpUrl: '',
        rtmpStreamKey: '',
        webRtcPublishUrl: '',
        hlsManifestUrl: '',
        webRtcPlaybackUrl: '',
      },
    } as any)

    const supabase = makeSupabase({
      data: { status: 'Live', cloudflare_stream_id: 'cf-uid-1' },
      error: null,
    })

    const result = await getLivePlaybackInfo(supabase as any, 'session-1', 'supplier-1')

    expect(result).toEqual({ status: 'cloudflare_error' })
  })

  it('missing cloudflare_stream_id on a Live session returns no_stream_id, without calling Cloudflare', async () => {
    const supabase = makeSupabase({
      data: { status: 'Live', cloudflare_stream_id: null },
      error: null,
    })

    const result = await getLivePlaybackInfo(supabase as any, 'session-1', 'supplier-1')

    expect(result).toEqual({ status: 'no_stream_id' })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('legacy Live session (pre-Milestone-A, cloudflare_stream_id null) is handled the same way as missing', async () => {
    const supabase = makeSupabase({
      data: { status: 'Live', cloudflare_stream_id: null },
      error: null,
    })

    const result = await getLivePlaybackInfo(supabase as any, 'legacy-session', 'supplier-1')

    expect(result.status).toBe('no_stream_id')
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('non-existent session returns not_found', async () => {
    const supabase = makeSupabase({ data: null, error: { message: 'not found' } })

    const result = await getLivePlaybackInfo(supabase as any, 'nonexistent', 'supplier-1')

    expect(result).toEqual({ status: 'not_found' })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('cross-supplier access: a session belonging to another supplier resolves as not_found, not leaking existence', async () => {
    // The ownership condition (.eq('supplier_id', supplierId)) means the
    // select simply finds nothing for a session owned by someone else —
    // there is no separate "belongs to another supplier" error message
    // that could confirm the session's existence to an unauthorized caller.
    const supabase = makeSupabase({ data: null, error: { message: 'not found' } })

    const result = await getLivePlaybackInfo(supabase as any, 'someone-elses-session', 'supplier-2')

    expect(result).toEqual({ status: 'not_found' })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('non-Live session (e.g. Ended) returns ended, without calling Cloudflare', async () => {
    const supabase = makeSupabase({
      data: { status: 'Ended', cloudflare_stream_id: 'cf-uid-1' },
      error: null,
    })

    const result = await getLivePlaybackInfo(supabase as any, 'session-1', 'supplier-1')

    expect(result).toEqual({ status: 'ended' })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('Scheduled session returns ended (not Live), without calling Cloudflare', async () => {
    const supabase = makeSupabase({
      data: { status: 'Scheduled', cloudflare_stream_id: null },
      error: null,
    })

    const result = await getLivePlaybackInfo(supabase as any, 'session-1', 'supplier-1')

    expect(result).toEqual({ status: 'ended' })
    expect(getLiveInput).not.toHaveBeenCalled()
  })

  it('Cloudflare API failure returns cloudflare_error, not a crash', async () => {
    vi.mocked(getLiveInput).mockRejectedValue(new Error('cloudflare unreachable'))

    const supabase = makeSupabase({
      data: { status: 'Live', cloudflare_stream_id: 'cf-uid-1' },
      error: null,
    })

    const result = await getLivePlaybackInfo(supabase as any, 'session-1', 'supplier-1')

    expect(result).toEqual({ status: 'cloudflare_error' })
  })
})