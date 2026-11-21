import type { SupabaseClient } from '@supabase/supabase-js'

// The signed-in user's id, checked locally where possible, for hot paths
// (middleware, the current-user lookup, the heartbeat route). getClaims()
// still refreshes expired tokens, then verifies the signature against the
// project's public signing keys instead of calling Supabase Auth (it falls
// back to Auth while the project signs with a legacy symmetric key).
//
// Trade-off: a session revoked on the Auth server stays usable until its
// token expires (1 hour by default). Money and state-changing actions keep
// using getUser(); RLS and RPC checks are unchanged.
//
// Signing keys are managed here rather than by supabase-js, whose fetch
// has no timeout, isn't shared between concurrent requests and stores
// nothing on failure (when Supabase slowed down, page views hung for up to
// ~270 s). So:
// 1. one fetch at a time per process, with a timeout;
// 2. past KEYS_REFRESH_MS the old copy is used while refreshing in the
//    background (a token signed with an unknown key is still fetched);
// 3. after a failure, wait KEYS_RETRY_PAUSE_MS (or KEYS_FIRST_LOAD_RETRY_MS
//    if keys never loaded).
// Before the first successful load, a request that can't get keys counts
// as signed out rather than hanging.

type SigningKeys = NonNullable<NonNullable<Parameters<SupabaseClient['auth']['getClaims']>[1]>['keys']>

export const KEYS_REFRESH_MS = 10 * 60_000
export const KEYS_FETCH_TIMEOUT_MS = 3_000
export const KEYS_RETRY_PAUSE_MS = 30_000
// Shorter while keys have never loaded, since those requests count as
// signed out.
export const KEYS_FIRST_LOAD_RETRY_MS = 2_000

let keys: SigningKeys | null = null
let fetchedAt = 0
let pausedUntil = 0
let inflight: Promise<SigningKeys> | null = null

// For tests (src/test/setup.ts loads an empty set so tests never fetch).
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
    // Empty is valid: a legacy symmetric key is checked via Supabase Auth.
    keys = body.keys as SigningKeys
    fetchedAt = Date.now()
    return keys
  } catch (error) {
    pausedUntil = Date.now() + (keys ? KEYS_RETRY_PAUSE_MS : KEYS_FIRST_LOAD_RETRY_MS)
    console.error('Could not load the auth signing keys; using the last ones loaded, if any:', error)
    throw error
  }
}

// Exported for tests: the keys, or null if never loaded and unavailable now.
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
