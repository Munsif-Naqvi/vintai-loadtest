import { describe, it, expect, vi, beforeEach } from 'vitest'

// A tiny stand-in for Next's data cache: entries by key, tags kept, a
// throwing loader stores nothing (as unstable_cache does).
const next = vi.hoisted(() => {
  const store = new Map<string, unknown>()
  return {
    store,
    calls: [] as { keyParts: string[]; tags?: string[]; revalidate?: number | false }[],
    unstable_cache: vi.fn(
      (load: () => Promise<unknown>, keyParts: string[], options: { tags?: string[]; revalidate?: number | false }) => {
        next.calls.push({ keyParts, ...options })
        const key = JSON.stringify(keyParts)
        return async () => {
          if (store.has(key)) return store.get(key)
          const value = await load()
          store.set(key, value)
          return value
        }
      }
    ),
    revalidateTag: vi.fn(),
  }
})
vi.mock('next/cache', () => ({ unstable_cache: next.unstable_cache, revalidateTag: next.revalidateTag }))

import {
  cachePublic,
  isCacheableResult,
  PUBLIC_REVALIDATE_SECONDS,
  PUBLIC_TAGS,
  refreshPublicData,
  REFILL_PAUSE_MS,
  resetPublicCacheState,
} from './public-cache'

// Past the pause after a failed or empty refill (see public-cache-protection.test.ts).
const afterPause = () => vi.setSystemTime(Date.now() + REFILL_PAUSE_MS + 1)

beforeEach(() => {
  resetPublicCacheState()
  vi.useFakeTimers({ toFake: ['Date'] })
  next.store.clear()
  next.calls.length = 0
  next.unstable_cache.mockClear()
  next.revalidateTag.mockReset()
})

describe('isCacheableResult: only successful, non-empty results are shared', () => {
  it.each([
    ['null (e.g. a listing lookup that failed or found nothing)', null],
    ['undefined', undefined],
    ['an empty list', []],
    ['{ ok: false }', { ok: false }],
    ["{ kind: 'error' }", { kind: 'error' }],
  ])('not cached: %s', (_name, value) => {
    expect(isCacheableResult(value)).toBe(false)
  })

  it.each([
    ['a non-empty list', [{ id: 'l1' }]],
    ['{ ok: true } with no rows (an empty catalogue is a real answer)', { ok: true, sessions: [] }],
    ["{ kind: 'results' }", { kind: 'results', page: { items: [] } }],
  ])('cached: %s', (_name, value) => {
    expect(isCacheableResult(value)).toBe(true)
  })
})

describe('cachePublic', () => {
  it('stores under public + key + args, with the tags and the 60 s backstop', async () => {
    const load = vi.fn().mockResolvedValue({ ok: true, rows: [1] })

    await cachePublic('search', [{ q: 'nike' }], [PUBLIC_TAGS.listings], load)

    expect(next.calls[0]).toEqual({
      keyParts: ['public', 'search', JSON.stringify([{ q: 'nike' }])],
      tags: ['public:listings'],
      revalidate: PUBLIC_REVALIDATE_SECONDS,
    })
    expect(PUBLIC_REVALIDATE_SECONDS).toBe(60)
  })

  it('a second visit with the same arguments is served from the cache: one database read', async () => {
    const load = vi.fn().mockResolvedValue({ ok: true, rows: [1] })

    const first = await cachePublic('search', ['nike'], [PUBLIC_TAGS.listings], load)
    const second = await cachePublic('search', ['nike'], [PUBLIC_TAGS.listings], load)

    expect(second).toEqual(first)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('different arguments are different entries', async () => {
    const load = vi.fn().mockResolvedValue({ ok: true })

    await cachePublic('search', ['nike'], [PUBLIC_TAGS.listings], load)
    await cachePublic('search', ['adidas'], [PUBLIC_TAGS.listings], load)

    expect(load).toHaveBeenCalledTimes(2)
  })

  it('a failed read is returned to the visitor but never cached: the next visit after the pause asks again', async () => {
    const load = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, rows: [1] })

    expect(await cachePublic('search', ['nike'], [PUBLIC_TAGS.listings], load)).toEqual({ ok: false })
    afterPause()
    expect(await cachePublic('search', ['nike'], [PUBLIC_TAGS.listings], load)).toEqual({ ok: true, rows: [1] })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('a custom rule can refuse partial results', async () => {
    const load = vi.fn().mockResolvedValue({ newArrivals: null, failedCategories: [] })

    await cachePublic('home', [], [PUBLIC_TAGS.listings], load, (v) => v.newArrivals !== null)
    afterPause()
    await cachePublic('home', [], [PUBLIC_TAGS.listings], load, (v) => v.newArrivals !== null)

    expect(load).toHaveBeenCalledTimes(2)
  })

  it('outside a Next.js request (no incremental cache) it just runs the query', async () => {
    next.unstable_cache.mockImplementationOnce(() => async () => {
      throw new Error('Invariant: incrementalCache missing in unstable_cache')
    })
    const load = vi.fn().mockResolvedValue({ ok: true })

    expect(await cachePublic('x', [], [PUBLIC_TAGS.live], load)).toEqual({ ok: true })
  })

  it('a real error from the query is not swallowed', async () => {
    const load = vi.fn().mockRejectedValue(new Error('boom'))

    await expect(cachePublic('x', [], [PUBLIC_TAGS.live], load)).rejects.toThrow('boom')
  })
})

describe('refreshPublicData', () => {
  it('expires each tag immediately (not stale-while-revalidate), so the next visit is fresh', () => {
    refreshPublicData(PUBLIC_TAGS.listings, PUBLIC_TAGS.live)

    expect(next.revalidateTag).toHaveBeenCalledWith('public:listings', { expire: 0 })
    expect(next.revalidateTag).toHaveBeenCalledWith('public:live', { expire: 0 })
  })

  it('never throws, so a refresh problem can never fail the write that already happened', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    next.revalidateTag.mockImplementation(() => {
      throw new Error('cache backend down')
    })

    expect(() => refreshPublicData(PUBLIC_TAGS.reviews)).not.toThrow()
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('outside a Next.js request there is nothing to refresh, and nothing is logged', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    next.revalidateTag.mockImplementation(() => {
      throw new Error('Invariant: static generation store missing in revalidateTag public:live')
    })

    refreshPublicData(PUBLIC_TAGS.live)

    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })
})
