import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createLiveInput, deleteLiveInput } from './stream'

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
  it('returns uid and ingest credentials on success', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        result: {
          uid: 'cf-uid-1',
          rtmps: { url: 'rtmps://example/live', streamKey: 'key-rtmps' },
          rtmp: { url: 'rtmp://example/live', streamKey: 'key-rtmp' },
        },
      }),
    } as any)

    const result = await createLiveInput('test session')

    expect(result.uid).toBe('cf-uid-1')
    expect(result.ingest.rtmpsUrl).toBe('rtmps://example/live')
    expect(result.ingest.rtmpsStreamKey).toBe('key-rtmps')
  })

  it('always sends a follow-up PUT (not PATCH) to guarantee recording.mode=automatic and preferLowLatency=true — confirmed required via live testing (2026-08-13): POST alone does not reliably persist preferLowLatency, and PATCH against this endpoint returns error 10405', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        result: {
          uid: 'cf-uid-1',
          rtmps: { url: 'rtmps://example/live', streamKey: 'key-rtmps' },
          rtmp: { url: 'rtmp://example/live', streamKey: 'key-rtmp' },
        },
      }),
    } as any)

    await createLiveInput('test session')

    expect(global.fetch).toHaveBeenCalledTimes(2)

    const [, postInit] = vi.mocked(global.fetch).mock.calls[0]
    expect((postInit as RequestInit).method).toBe('POST')

    const [putUrl, putInit] = vi.mocked(global.fetch).mock.calls[1]
    expect((putInit as RequestInit).method).toBe('PUT')
    expect(putUrl).toContain('/live_inputs/cf-uid-1')

    const putBody = JSON.parse((putInit as RequestInit).body as string)
    expect(putBody.recording).toEqual({ mode: 'automatic' })
    expect(putBody.preferLowLatency).toBe(true)
  })

  it('still returns the live input even if the follow-up PUT fails — non-fatal by design, since the input is still usable for ingest', async () => {
    vi.mocked(global.fetch)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          result: {
            uid: 'cf-uid-1',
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

    expect(result.uid).toBe('cf-uid-1')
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

    await expect(deleteLiveInput('cf-uid-1')).resolves.toBeUndefined()
  })

  it('throws when Cloudflare rejects the deletion', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    } as any)

    await expect(deleteLiveInput('cf-uid-1')).rejects.toThrow()
  })
})