import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Next's data cache replaced by one that always misses, so every call
// reaches the refill: the case these rules exist for (expired copies,
// first visits, a struggling database).
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => () => fn(),
  revalidateTag: vi.fn(),
}))

import { cachePublic, refreshPublicData, resetPublicCacheState, REFILL_PAUSE_MS } from './public-cache'

const TAGS = ['public:listings']
const ok = (n: number) => ({ ok: true as const, items: [n] })
const failed = { ok: false as const, error: 'unavailable' }

beforeEach(() => {
  resetPublicCacheState()
  vi.useFakeTimers({ now: Date.parse('2026-11-20T10:00:00Z'), toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('rule 1: one refill at a time', () => {
  it('100 visitors missing together share one database read', async () => {
    let resolve!: (v: unknown) => void
    const load = vi.fn(() => new Promise((r) => (resolve = r)))
    const visits = Array.from({ length: 100 }, () => cachePublic('home', [], TAGS, load))
    resolve(ok(1))
    const results = await Promise.all(visits)
    expect(load).toHaveBeenCalledTimes(1)
    expect(results.every((r) => JSON.stringify(r) === JSON.stringify(ok(1)))).toBe(true)
  })
})

describe('rule 2: a failed refill serves the last good copy', () => {
  it('error result → last good copy, not the error', async () => {
    const load = vi.fn().mockResolvedValueOnce(ok(1)).mockResolvedValueOnce(failed)
    expect(await cachePublic('home', [], TAGS, load)).toEqual(ok(1))
    expect(await cachePublic('home', [], TAGS, load)).toEqual(ok(1))
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('a thrown error (e.g. timeout) → last good copy', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const load = vi.fn().mockResolvedValueOnce(ok(1)).mockRejectedValueOnce(new Error('522'))
    await cachePublic('home', [], TAGS, load)
    expect(await cachePublic('home', [], TAGS, load)).toEqual(ok(1))
    error.mockRestore()
  })

  it('a genuine "not found" is never covered up by an old copy', async () => {
    const load = vi.fn().mockResolvedValueOnce({ id: 'l1' }).mockResolvedValueOnce(null)
    expect(await cachePublic('listing', ['l1'], TAGS, load)).toEqual({ id: 'l1' })
    expect(await cachePublic('listing', ['l1'], TAGS, load)).toBeNull()
  })

  it('no good copy yet: the error result is returned as before', async () => {
    expect(await cachePublic('home', [], TAGS, vi.fn().mockResolvedValue(failed))).toEqual(failed)
  })
})

describe('rule 3: pause before asking a struggling database again', () => {
  it('after a failure, visits within the pause make no database read; after it, one does', async () => {
    const load = vi.fn().mockResolvedValueOnce(ok(1)).mockResolvedValueOnce(failed).mockResolvedValue(ok(2))
    await cachePublic('home', [], TAGS, load) // good copy
    await cachePublic('home', [], TAGS, load) // fails → pause

    for (let i = 0; i < 50; i++) expect(await cachePublic('home', [], TAGS, load)).toEqual(ok(1))
    expect(load).toHaveBeenCalledTimes(2)

    vi.setSystemTime(Date.now() + REFILL_PAUSE_MS + 1)
    expect(await cachePublic('home', [], TAGS, load)).toEqual(ok(2))
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('a write that refreshes the entry\'s tag ends the pause at once', async () => {
    const load = vi.fn().mockResolvedValueOnce(failed).mockResolvedValue(ok(2))
    await cachePublic('home', [], TAGS, load)
    refreshPublicData('public:listings')
    expect(await cachePublic('home', [], TAGS, load)).toEqual(ok(2))
  })

  it('an empty result pauses too (a burst of misses for nothing can\'t hammer the database)', async () => {
    const load = vi.fn().mockResolvedValue([])
    for (let i = 0; i < 20; i++) await cachePublic('covers', [['x']], TAGS, load)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('entries are independent: one page\'s pause never blocks another', async () => {
    await cachePublic('home', [], TAGS, vi.fn().mockResolvedValue(failed))
    const other = vi.fn().mockResolvedValue(ok(3))
    expect(await cachePublic('listings', [], TAGS, other)).toEqual(ok(3))
    expect(other).toHaveBeenCalledTimes(1)
  })
})
