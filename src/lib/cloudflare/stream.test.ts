import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createLiveInput, deleteLiveInput, getLiveInput } from './stream'

const originalFetch = global.fetch

beforeEach(() => {
  process.env.CLOUDFLARE_API_TOKEN = 'test-token'
  process.env.CLOUDFLARE_ACCOUNT_ID = 'test-account'
  global.fetch = vi.fn()
})

afterEach(() => {
  global.fetch = originalFetch
})

describe('createLiveInput', () => {
  it('returns uid, ingest credentials, and a derived HLS manifest URL on success', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        result: {
          uid: '0123456789abcdef0123456789abcdef',
          rtmps: { url: 'rtmps://example/live', streamKey: 'key-rtmps' },
          rtmp: { url: 'rtmp://example/live', streamKey: 'key-rtmp' },
          webRTC: { url: 'https://customer-x.cloudflarestream.com/0123456789abcdef0123456789abcdef/webRTC/publish' },
          webRTCPlayback: { url: 'https://customer-x.cloudflarestream.com/0123456789abcdef0123456789abcdef/webRTC/play' },
        },
      }),
    } as any)

    const result = await createLiveInput('test session')

    expect(result.uid).toBe('0123456789abcdef0123456789abcdef')
    expect(result.ingest.rtmpsUrl).toBe('rtmps://example/live')
    expect(result.ingest.rtmpsStreamKey).toBe('key-rtmps')
    expect(result.ingest.webRtcPublishUrl).toBe(
      'https://customer-x.cloudflarestream.com/0123456789abcdef0123456789abcdef/webRTC/publish'
    )
    expect(result.ingest.hlsManifestUrl).toBe(
      'https://customer-x.cloudflarestream.com/0123456789abcdef0123456789abcdef/manifest/video.m3u8'
    )
    expect(result.ingest.webRtcPlaybackUrl).toBe(
      'https://customer-x.cloudflarestream.com/0123456789abcdef0123456789abcdef/webRTC/play'
    )
  })

  it('falls back to empty hlsManifestUrl and webRtcPlaybackUrl when webRTCPlayback is absent, rather than throwing', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        result: {
          uid: '0123456789abcdef0123456789abcdef',
          rtmps: { url: 'rtmps://example/live', streamKey: 'key-rtmps' },
          rtmp: { url: 'rtmp://example/live', streamKey: 'key-rtmp' },
        },
      }),
    } as any)

    const result = await createLiveInput('test session')

    expect(result.ingest.hlsManifestUrl).toBe('')
    expect(result.ingest.webRtcPlaybackUrl).toBe('')
  })

  it('falls back to an empty string when webRTC is absent from the response, rather than throwing', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        result: {
          uid: '0123456789abcdef0123456789abcdef',
          rtmps: { url: 'rtmps://example/live', streamKey: 'key-rtmps' },
          rtmp: { url: 'rtmp://example/live', streamKey: 'key-rtmp' },
        },
      }),
    } as any)

    const result = await createLiveInput('test session')

    expect(result.ingest.webRtcPublishUrl).toBe('')
  })

  it('always sends a follow-up PUT (not PATCH) to guarantee recording.mode=automatic, and does NOT force preferLowLatency — confirmed via live testing (2026-08-13): PATCH against this endpoint returns error 10405, and enabling preferLowLatency separately caused Cloudflare\'s own player SDK LL-HLS-beta negotiation to fail with a 405, breaking playback entirely', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        result: {
          uid: '0123456789abcdef0123456789abcdef',
          rtmps: { url: 'rtmps://example/live', streamKey: 'key-rtmps' },
          rtmp: { url: 'rtmp://example/live', streamKey: 'key-rtmp' },
        },
      }),
    } as any)

    await createLiveInput('test session')

    expect(global.fetch).toHaveBeenCalledTimes(2)

    const [, postInit] = vi.mocked(global.fetch).mock.calls[0]
    expect((postInit as RequestInit).method).toBe('POST')
    const postBody = JSON.parse((postInit as RequestInit).body as string)
    expect(postBody.preferLowLatency).toBeUndefined()

    const [putUrl, putInit] = vi.mocked(global.fetch).mock.calls[1]
    expect((putInit as RequestInit).method).toBe('PUT')
    expect(putUrl).toContain('/live_inputs/0123456789abcdef0123456789abcdef')

    const putBody = JSON.parse((putInit as RequestInit).body as string)
    expect(putBody.recording).toEqual({ mode: 'automatic' })
    expect(putBody.preferLowLatency).toBeUndefined()
  })

  it('still returns the live input even if the follow-up PUT fails — non-fatal by design, since the input is still usable for ingest', async () => {
    vi.mocked(global.fetch)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          result: {
            uid: '0123456789abcdef0123456789abcdef',
            rtmps: { url: 'rtmps://example/live', streamKey: 'key-rtmps' },
            rtmp: { url: 'rtmp://example/live', streamKey: 'key-rtmp' },
          },
        }),
      } as any)
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ success: false }),
      } as any)

    const result = await createLiveInput('test session')

    expect(result.uid).toBe('0123456789abcdef0123456789abcdef')
  })

  it('throws when Cloudflare returns success: false', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: false, errors: [{ message: 'bad request' }] }),
    } as any)

    await expect(createLiveInput()).rejects.toThrow()
  })

  it('throws when the HTTP response is not ok', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    } as any)

    await expect(createLiveInput()).rejects.toThrow()
  })

  it('throws when CLOUDFLARE_API_TOKEN is missing, without calling fetch', async () => {
    delete process.env.CLOUDFLARE_API_TOKEN

    await expect(createLiveInput()).rejects.toThrow(/CLOUDFLARE_API_TOKEN/)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('throws when CLOUDFLARE_ACCOUNT_ID is missing, without calling fetch', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID

    await expect(createLiveInput()).rejects.toThrow(/CLOUDFLARE_ACCOUNT_ID/)
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe('deleteLiveInput', () => {
  it('resolves on success', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as any)

    await expect(deleteLiveInput('0123456789abcdef0123456789abcdef')).resolves.toBeUndefined()
  })

  it('throws when Cloudflare rejects the deletion', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    } as any)

    await expect(deleteLiveInput('0123456789abcdef0123456789abcdef')).rejects.toThrow()
  })

  it('refuses a malformed uid without calling Cloudflare (no path traversal to other Stream endpoints)', async () => {
    vi.mocked(global.fetch).mockClear()

    await expect(deleteLiveInput('../0123456789abcdef0123456789abcdef')).rejects.toThrow(
      'Invalid Cloudflare live input id.'
    )
    await expect(getLiveInput('cf-uid-1')).rejects.toThrow('Invalid Cloudflare live input id.')
    expect(global.fetch).not.toHaveBeenCalled()
  })
})