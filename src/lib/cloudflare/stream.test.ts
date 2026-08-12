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