import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { revalidateTag, unstable_cache } from 'next/cache'

// Shared cache for the public browsing pages. Only public data, read with
// an anon client, so nothing personal can be stored; per-user pages
// (orders, checkout, a supplier's own listings) aren't cached.
//
// Fresh instantly when a write calls refreshPublicData(tag), otherwise
// within PUBLIC_REVALIDATE_SECONDS (e.g. a pg_cron expiry no app code sees).

export const PUBLIC_REVALIDATE_SECONDS = 60

export const PUBLIC_TAGS = {
  // Listing content, media, stock, status. Refreshed by listing writes and
  // the webhook's stock claim/release.
  listings: 'public:listings',
  // Live/upcoming sessions and what each presents.
  live: 'public:live',
  reviews: 'public:reviews',
  // Public supplier profiles (name, avatar).
  suppliers: 'public:suppliers',
} as const

export type PublicTag = (typeof PUBLIC_TAGS)[keyof typeof PUBLIC_TAGS]

// One session's watch-page data, so 10,000 viewers read it once. Per
// session, so one session's changes never clear another's.
export function liveSessionTag(sessionId: string): string {
  return `public:live-session:${sessionId}`
}

let anonClient: SupabaseClient | null = null

// One cookie-less client per server process.
export function publicSupabase(): SupabaseClient {
  anonClient ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://supabase-url-not-configured.invalid',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'anon-key-not-configured',
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
  )
  return anonClient
}

// Errors ({ ok: false }, { kind: 'error' }, null, []) are never cached, or
// one hiccup would be shown to every visitor for a minute.
export function isCacheableResult(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') {
    const v = value as { ok?: unknown; kind?: unknown }
    if (v.ok === false || v.kind === 'error') return false
  }
  return true
}

class NotCacheable<T> extends Error {
  constructor(readonly value: T) {
    super('public cache: result not cached')
  }
}

// Overload protection. Since failures aren't cached, a struggling database
// would otherwise get every visitor's read and never recover. Per entry,
// per server process:
// 1. One refill at a time: concurrent misses share one read.
// 2. A failed refill serves the last good copy (real errors only; a
//    genuine empty or "not found" is never covered up).
// 3. After a failed or empty refill, wait REFILL_PAUSE_MS before asking
//    again; a write refreshing the entry's tags ends the pause.

export const REFILL_PAUSE_MS = 5_000
const MAX_TRACKED_ENTRIES = 2_000

interface EntryState {
  tags: readonly string[]
  lastGood?: { value: unknown }
  inflight?: Promise<unknown>
  pausedUntil?: number
  failure?: { value: unknown; isError: boolean }
}

const entries = new Map<string, EntryState>()

// LRU, so memory stays bounded.
function entryState(id: string, tags: readonly string[]): EntryState {
  let state = entries.get(id)
  if (state) {
    entries.delete(id)
  } else {
    state = { tags }
    if (entries.size >= MAX_TRACKED_ENTRIES) entries.delete(entries.keys().next().value!)
  }
  entries.set(id, state)
  return state
}

// Exported for tests.
export function isErrorResult(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const v = value as { ok?: unknown; kind?: unknown }
  return v.ok === false || v.kind === 'error'
}

// Exported for tests: forgets all per-entry state.
export function resetPublicCacheState(): void {
  entries.clear()
}

// Rule 1: one database read per entry at a time.
function loadOnce<T>(state: EntryState, load: () => Promise<T>): Promise<T> {
  state.inflight ??= load().finally(() => {
    state.inflight = undefined
  })
  return state.inflight as Promise<T>
}

// Runs load() through Next's data cache. Results must be JSON-serializable
// (convert Map/Set first). Outside a Next request (tests, scripts) load()
// just runs uncached.
export async function cachePublic<T>(
  key: string,
  args: readonly unknown[],
  tags: readonly string[],
  load: () => Promise<T>,
  cacheable: (value: T) => boolean = isCacheableResult
): Promise<T> {
  const id = JSON.stringify([key, args])
  const state = entryState(id, tags)

  // Rule 3: pausing after a failed or empty refill.
  if (state.pausedUntil !== undefined && Date.now() < state.pausedUntil && state.failure) {
    return (state.failure.isError && state.lastGood ? state.lastGood.value : state.failure.value) as T
  }

  const cached = unstable_cache(
    async () => {
      let value: T
      try {
        value = await loadOnce(state, load)
      } catch (error) {
        state.failure = { value: undefined, isError: true }
        state.pausedUntil = Date.now() + REFILL_PAUSE_MS
        throw error
      }
      // Throw to keep it out of the cache; caught below.
      if (!cacheable(value)) {
        state.failure = { value, isError: isErrorResult(value) }
        state.pausedUntil = Date.now() + REFILL_PAUSE_MS
        throw new NotCacheable(value)
      }
      state.failure = undefined
      state.pausedUntil = undefined
      return value
    },
    ['public', key, JSON.stringify(args)],
    { tags: [...tags], revalidate: PUBLIC_REVALIDATE_SECONDS }
  )
  try {
    const value = await cached()
    state.lastGood = { value }
    return value
  } catch (error) {
    if (error instanceof NotCacheable) {
      // Rule 2.
      return (isErrorResult(error.value) && state.lastGood ? state.lastGood.value : error.value) as T
    }
    if (error instanceof Error && error.message.includes('incrementalCache missing')) {
      return load()
    }
    if (state.lastGood) {
      console.error(`Public cache: refill of "${key}" failed; serving the last good copy:`, error)
      return state.lastGood.value as T
    }
    throw error
  }
}

// Expires tagged entries now. Never throws: a missed refresh just catches
// up within PUBLIC_REVALIDATE_SECONDS and must not fail the write.
export function refreshPublicData(...tags: string[]): void {
  // End any refill pause (rule 3); the last good copy stays as a fallback.
  for (const state of entries.values()) {
    if (state.tags.some((tag) => tags.includes(tag))) state.pausedUntil = undefined
  }
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 })
    } catch (error) {
      // Outside a Next.js request there is nothing to refresh.
      if (!(error instanceof Error && error.message.includes('static generation store missing'))) {
        console.error(`Could not refresh cached public data "${tag}":`, error)
      }
    }
  }
}
