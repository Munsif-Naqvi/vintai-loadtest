import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  createSuggestController,
  fetchListingSuggestions,
  nextActiveIndex,
  resolveEnter,
  SUGGEST_DEBOUNCE_MS,
  type SuggestState,
  type SuggestionsResult,
} from '../hooks/listing-suggestions'
import type { ListingSuggestion } from '../types'

const s = (id: string): ListingSuggestion => ({ id, title: `T ${id}`, brand: 'B', category: 'Shorts', price: 10, status: 'Published' })

const res = (suggestions: ListingSuggestion[], scope: 'direct' | 'alternatives' = 'direct'): SuggestionsResult =>
  ({ suggestions, scope, interpretation: null })

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function setup() {
  const states: SuggestState[] = []
  const calls: { query: string; signal: AbortSignal; d: ReturnType<typeof deferred<SuggestionsResult>> }[] = []
  const fetchSuggestions = vi.fn((query: string, signal: AbortSignal) => {
    const d = deferred<SuggestionsResult>()
    calls.push({ query, signal, d })
    return d.promise
  })
  const controller = createSuggestController({ fetchSuggestions, onChange: (state) => states.push(state) })
  const last = () => states[states.length - 1]
  return { controller, fetchSuggestions, calls, states, last }
}

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve)).then(() => Promise.resolve())

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('createSuggestController: debounce and minimum length', () => {
  it('does nothing below 2 characters (after trimming)', () => {
    const { controller, fetchSuggestions, states } = setup()
    controller.update('l')
    controller.update('  l  ')
    vi.advanceTimersByTime(1000)
    expect(fetchSuggestions).not.toHaveBeenCalled()
    expect(states).toEqual([])
  })

  it('waits 250 ms after the last keystroke, then sends one request for the latest query', () => {
    const { controller, fetchSuggestions, last } = setup()
    controller.update('le')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS - 50)
    controller.update('lev')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS - 50)
    controller.update('levi')
    expect(fetchSuggestions).not.toHaveBeenCalled()
    expect(last()).toEqual({ status: 'loading', query: 'levi', suggestions: [] })
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    expect(fetchSuggestions).toHaveBeenCalledTimes(1)
    expect(fetchSuggestions.mock.calls[0][0]).toBe('levi')
  })

  it('normalizes whitespace and skips a re-request for the query already shown', async () => {
    const { controller, fetchSuggestions, calls, last } = setup()
    controller.update('  levi   jeans ')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    expect(fetchSuggestions.mock.calls[0][0]).toBe('levi jeans')
    calls[0].d.resolve(res([s('1')]))
    await flush()
    expect(last()).toEqual({ status: 'ready', query: 'levi jeans', suggestions: [s('1')], scope: 'direct', interpretation: null })
    controller.update('levi jeans ')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    expect(fetchSuggestions).toHaveBeenCalledTimes(1)
  })

  it('shortening below 2 characters cancels the pending request and goes idle', () => {
    const { controller, fetchSuggestions, last } = setup()
    controller.update('le')
    controller.update('l')
    vi.advanceTimersByTime(1000)
    expect(fetchSuggestions).not.toHaveBeenCalled()
    expect(last()).toEqual({ status: 'idle' })
  })
})

describe('createSuggestController: stale and overlapping requests', () => {
  it('aborts the previous request when a new one starts', () => {
    const { controller, calls } = setup()
    controller.update('le')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    controller.update('levis')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    expect(calls[0].signal.aborted).toBe(true)
    expect(calls[1].signal.aborted).toBe(false)
  })

  it('an older response arriving after a newer one never replaces it', async () => {
    const { controller, calls, last } = setup()
    controller.update('le')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    controller.update('levis')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    calls[1].d.resolve(res([s('new')]))
    await flush()
    calls[0].d.resolve(res([s('old')])) // a fetch that ignored its abort
    await flush()
    expect(last()).toEqual({ status: 'ready', query: 'levis', suggestions: [s('new')], scope: 'direct', interpretation: null })
  })

  it('a stale failure is ignored too', async () => {
    const { controller, calls, last } = setup()
    controller.update('le')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    controller.update('levis')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    calls[1].d.resolve(res([s('new')]))
    await flush()
    calls[0].d.reject(new Error('late failure'))
    await flush()
    expect(last()).toMatchObject({ status: 'ready', query: 'levis' })
  })

  it('keeps the previous suggestions visible while the next request loads', async () => {
    const { controller, calls, last } = setup()
    controller.update('lev')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    calls[0].d.resolve(res([s('1')]))
    await flush()
    controller.update('levi')
    expect(last()).toEqual({ status: 'loading', query: 'levi', suggestions: [s('1')] })
  })

  it('dispose cancels everything; nothing is emitted afterwards', async () => {
    const { controller, calls, states } = setup()
    controller.update('levis')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    const before = states.length
    controller.dispose()
    expect(calls[0].signal.aborted).toBe(true)
    calls[0].d.resolve(res([s('1')]))
    await flush()
    expect(states.length).toBe(before)
  })
})

describe('createSuggestController: empty and error states', () => {
  it('an empty response is ready with no suggestions', async () => {
    const { controller, calls, last } = setup()
    controller.update('zzzz')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    calls[0].d.resolve(res([]))
    await flush()
    expect(last()).toEqual({ status: 'ready', query: 'zzzz', suggestions: [], scope: 'direct', interpretation: null })
  })

  it('a failed request is an error, distinct from "no matches", and retyping retries', async () => {
    const { controller, calls, last, fetchSuggestions } = setup()
    controller.update('levis')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    calls[0].d.reject(new Error('503'))
    await flush()
    expect(last()).toEqual({ status: 'error', query: 'levis' })
    controller.update('levis')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    expect(fetchSuggestions).toHaveBeenCalledTimes(2)
  })
})

describe('fetchListingSuggestions', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('calls the suggest endpoint with the encoded query and returns its suggestions', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ suggestions: [s('1')], scope: 'direct', interpretation: null }) })
    vi.stubGlobal('fetch', fetchMock)
    const signal = new AbortController().signal
    expect(await fetchListingSuggestions('denim & co', signal)).toEqual(res([s('1')]))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/listings/suggest?q=denim%20%26%20co')
    expect(fetchMock.mock.calls[0][1].signal).toBe(signal)
  })

  it('throws (an error state, not an empty list) for non-2xx or malformed bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) }))
    await expect(fetchListingSuggestions('levis', new AbortController().signal)).rejects.toThrow()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [] }) }))
    await expect(fetchListingSuggestions('levis', new AbortController().signal)).rejects.toThrow()
  })
})

describe('keyboard model', () => {
  it('ArrowDown/ArrowUp move through suggestions plus the "Search all" option, wrapping', () => {
    // 2 suggestions + 1 "Search all" = 3 options
    expect(nextActiveIndex('ArrowDown', -1, 3)).toBe(0)
    expect(nextActiveIndex('ArrowDown', 0, 3)).toBe(1)
    expect(nextActiveIndex('ArrowDown', 2, 3)).toBe(0)
    expect(nextActiveIndex('ArrowUp', -1, 3)).toBe(2)
    expect(nextActiveIndex('ArrowUp', 0, 3)).toBe(-1)
    expect(nextActiveIndex('Home', 2, 3)).toBe(0)
    expect(nextActiveIndex('End', 0, 3)).toBe(2)
    expect(nextActiveIndex('ArrowDown', -1, 0)).toBe(-1)
  })

  it('Enter opens a highlighted suggestion, otherwise searches all listings', () => {
    const suggestions = [s('a'), s('b')]
    expect(resolveEnter(1, suggestions)).toEqual({ type: 'open_listing', listingId: 'b' })
    expect(resolveEnter(-1, suggestions)).toEqual({ type: 'search_all' })
    expect(resolveEnter(2, suggestions)).toEqual({ type: 'search_all' }) // the "Search all" option
    expect(resolveEnter(0, [])).toEqual({ type: 'search_all' })
  })
})

describe('alternatives in autocomplete', () => {
  it('an alternatives result keeps its scope and interpretation (so the box labels it)', async () => {
    const { controller, calls, last } = setup()
    controller.update('puma hoodies')
    vi.advanceTimersByTime(SUGGEST_DEBOUNCE_MS)
    const interpretation = { brand: null, brandAmbiguous: false, terms: 'puma hoodies', relaxedTerms: 'hoodies', unmatchedTerms: ['puma'] }
    calls[0].d.resolve({ suggestions: [s('nike')], scope: 'alternatives', interpretation })
    await flush()
    expect(last()).toEqual({ status: 'ready', query: 'puma hoodies', suggestions: [s('nike')], scope: 'alternatives', interpretation })
  })

  it('a response without a valid scope is an error, not an empty or unlabelled list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ suggestions: [s('1')] }) }))
    await expect(fetchListingSuggestions('levis', new AbortController().signal)).rejects.toThrow()
    vi.unstubAllGlobals()
  })
})
