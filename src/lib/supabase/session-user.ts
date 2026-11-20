import type { SupabaseClient } from '@supabase/supabase-js'

// The signed-in user's id, checked locally where possible, for code that
// runs on almost every request: the middleware, the current-user lookup
// behind every page, and the supplier heartbeat route.
//
// getClaims() loads the session the same way getUser() does, so an expired
// access token is still refreshed and its cookies rewritten. It then checks
// the token's signature against the project's public signing keys instead
// of calling Supabase Auth on every request. While the project still signs
// tokens with a symmetric (legacy) key it can't check locally, so it falls
// back to asking Supabase Auth, exactly like getUser().
//
// The trade-off: a session revoked on the Auth server (signed out
// elsewhere, user deleted) stays usable until its access token expires
// (1 hour by default). Actions that move money or change state keep
// calling getUser(), which always asks Supabase Auth. The database also
// still sees every request's token, so RLS and RPC checks are unchanged.
//
// The signing keys (load test 2026-11-20). supabase-js caches them for 10
// minutes per process, but fetches with no timeout, lets every request that
// finds the cache expired fetch at once, and stores nothing when a fetch
// fails. When Supabase slowed down, every signed-in page view hung on that
// fetch (some for ~270 s) and retried it on the next request. So the keys
// are kept here and handed to getClaims({ keys }):
// 1. one fetch at a time per process, with a timeout;
// 2. when the copy is older than KEYS_REFRESH_MS, it is still used while a
//    refresh runs in the background (signing keys rarely change, and a
//    token signed with a newer key is still checked: supabase-js fetches
//    a key it doesn't know);
// 3. after a failed fetch, KEYS_RETRY_PAUSE_MS (30 s) before trying again,
//    or KEYS_FIRST_LOAD_RETRY_MS (2 s) if none have ever loaded.
// Until the keys have been loaded once, a request that can't get them
// counts as signed out rather than hanging: only possible when a server
// starts while Supabase Auth is unreachable.

type SigningKeys = NonNullable<NonNullable<Parameters<SupabaseClient['auth']['getClaims']>[1]>['keys']>

export const KEYS_REFRESH_MS = 10 * 60_000
export const KEYS_FETCH_TIMEOUT_MS = 3_000
export const KEYS_RETRY_PAUSE_MS = 30_000
// Shorter while no keys have ever loaded: those requests count as signed
// out, so a fresh server retries soon (still never more than one fetch at
// a time, or one every 2 s).
export const KEYS_FIRST_LOAD_RETRY_MS = 2_000

let keys: SigningKeys | null = null
let fetchedAt = 0
let pausedUntil = 0
let inflight: Promise<SigningKeys> | null = null

// For tests: start from a given set (src/test/setup.ts loads an empty set,
// so tests that fake getClaims never reach the network).
export function setSigningKeysForTests(value: SigningKeys | null): void {
  keys = value
  fetchedAt = value ? Date.now() : 0
  pausedUntil = 0
  inflight = null
}

// Exported for tests.
export function resetSigningKeys(): void {
  keys = null
  fetchedAt = 0
  pausedUntil = 0
  inflight = null
}

async function fetchSigningKeys(): Promise<SigningKeys> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/.well-known/jwks.json`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '' },
      signal: AbortSignal.timeout(KEYS_FETCH_TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const body = (await response.json()) as { keys?: unknown }
    if (!Array.isArray(body.keys)) throw new Error('no keys in the response')
    // An empty list is valid: the project still signs with a legacy
    // symmetric key, which getClaims checks with Supabase Auth instead.
    keys = body.keys as SigningKeys
    fetchedAt = Date.now()
    return keys
  } catch (error) {
    pausedUntil = Date.now() + (keys ? KEYS_RETRY_PAUSE_MS : KEYS_FIRST_LOAD_RETRY_MS)
    console.error('Could not load the auth signing keys; using the last ones loaded, if any:', error)
    throw error
  }
}

// Exported for tests: the keys to check tokens with, or null if they have
// never been loaded and can't be right now.
export async function signingKeys(): Promise<SigningKeys | null> {
  const now = Date.now()
  if (keys && now - fetchedAt < KEYS_REFRESH_MS) return keys
  if (now < pausedUntil) return keys
  inflight ??= fetchSigningKeys().finally(() => {
    inflight = null
  })
  if (keys) {
    // Rule 2: refresh in the background, use the current copy now.
    inflight.catch(() => {})
    return keys
  }
  return inflight.catch(() => null)
}

export async function getSessionUserId(supabase: SupabaseClient): Promise<string | null> {
  const loaded = await signingKeys()
  if (!loaded) return null

  const { data, error } = await supabase.auth.getClaims(undefined, { keys: loaded })

  if (error || !data?.claims?.sub) {
    return null
  }

  return data.claims.sub
}
