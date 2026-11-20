import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { revalidateTag, unstable_cache } from 'next/cache'

// Shared cache for the public browsing pages: home, listings, search,
// listing detail, live discovery, the supplier directory and supplier pages.
// Without it every visit re-ran the same 5–10 queries for everyone.
//
// What is cached is public data only, read with a sign-in-free (anon)
// client, so nothing personal can ever be stored or served from it. Those
// pages ask only for published data, which RLS shows to everyone alike
// ("*_select_public" policies, RPCs granted to anon); the per-user "*_own"
// policies never change their results. Anything per-person (the user menu,
// a supplier's own listings, orders, checkout) is not cached, and
// checkout's live stock check stays.
//
// Freshness (decided 2026-11-16):
// - instantly, when an event changes the data: refreshPublicData(tag), called
//   by the writes listed next to each tag below
// - otherwise within PUBLIC_REVALIDATE_SECONDS (e.g. a session the pg_cron
//   sweep expires, which no app code sees)

export const PUBLIC_REVALIDATE_SECONDS = 60

export const PUBLIC_TAGS = {
  // Listing content, media, stock and status. Refreshed by every listing
  // write and by every stock change (Stripe webhook claim and release).
  listings: 'public:listings',
  // Live and upcoming sessions and what each is presenting. Refreshed by
  // scheduling, going live, presenting, ending and expiring.
  live: 'public:live',
  // Reviews and rating summaries. Refreshed by review submission.
  reviews: 'public:reviews',
  // Supplier profiles shown publicly (name, avatar). Refreshed by profile
  // edits.
  suppliers: 'public:suppliers',
} as const

export type PublicTag = (typeof PUBLIC_TAGS)[keyof typeof PUBLIC_TAGS]

// One live session's watch-page data (getCachedWatchPageData in
// features/live-sessions/queries/cached.ts), so 10,000 viewers opening a
// session read it once, not 10,000 times. Per session, so a switch in one
// session never clears another's. Refreshed by every write that changes
// what that session's watch page shows: starting, the first heartbeat,
// the startup extension, presenting, the upcoming list, ending, expiring.
export function liveSessionTag(sessionId: string): string {
  return `public:live-session:${sessionId}`
}

let anonClient: SupabaseClient | null = null

// One cookie-less client per server process; it never carries a session.
export function publicSupabase(): SupabaseClient {
  anonClient ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://supabase-url-not-configured.invalid',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'anon-key-not-configured',
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
  )
  return anonClient
}

// A result worth sharing: not a failure, and not empty. These queries
// report a database error as { ok: false }, { kind: 'error' }, null or [],
// so caching those would show one hiccup to every visitor for a minute
// (e.g. "not found" for a listing that exists). They are returned as usual
// and simply not cached; the next visit asks the database again.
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

// Runs load() through Next's data cache under key + args, tagged with tags.
// The result must be JSON-serializable (no Map or Set: convert first).
// Only results passing `cacheable` (default isCacheableResult) are stored.
//
// Outside a Next.js request (tests, scripts) there is no cache to use, and
// Next throws "incrementalCache missing": load() then simply runs uncached.
export async function cachePublic<T>(
  key: string,
  args: readonly unknown[],
  tags: readonly string[],
  load: () => Promise<T>,
  cacheable: (value: T) => boolean = isCacheableResult
): Promise<T> {
  const cached = unstable_cache(
    async () => {
      const value = await load()
      // Throwing keeps it out of the cache; caught below and returned.
      if (!cacheable(value)) throw new NotCacheable(value)
      return value
    },
    ['public', key, JSON.stringify(args)],
    { tags: [...tags], revalidate: PUBLIC_REVALIDATE_SECONDS }
  )
  try {
    return await cached()
  } catch (error) {
    if (error instanceof NotCacheable) {
      return error.value as T
    }
    if (error instanceof Error && error.message.includes('incrementalCache missing')) {
      return load()
    }
    throw error
  }
}

// Expires every cached entry with these tags immediately, so the next visit
// reads fresh data. Called after a write succeeds. Never throws: a missed
// refresh only means the page catches up within PUBLIC_REVALIDATE_SECONDS,
// and must never fail the write that already happened.
export function refreshPublicData(...tags: string[]): void {
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 })
    } catch (error) {
      // Outside a Next.js request (tests, scripts) there is nothing to refresh.
      if (!(error instanceof Error && error.message.includes('static generation store missing'))) {
        console.error(`Could not refresh cached public data "${tag}":`, error)
      }
    }
  }
}
