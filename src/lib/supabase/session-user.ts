import type { SupabaseClient } from '@supabase/supabase-js'

// The signed-in user's id, checked locally where possible, for code that
// runs on almost every request: the middleware, the current-user lookup
// behind every page, and the supplier heartbeat route.
//
// getClaims() loads the session the same way getUser() does, so an expired
// access token is still refreshed and its cookies rewritten. It then checks
// the token's signature against the project's public signing key, cached
// per server process for 10 minutes, instead of calling Supabase Auth on
// every request. While the project still signs tokens with a symmetric
// (legacy) key it can't check locally, so it falls back to asking Supabase
// Auth, exactly like getUser().
//
// The trade-off: a session revoked on the Auth server (signed out
// elsewhere, user deleted) stays usable until its access token expires
// (1 hour by default). Actions that move money or change state keep
// calling getUser(), which always asks Supabase Auth. The database also
// still sees every request's token, so RLS and RPC checks are unchanged.
export async function getSessionUserId(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims?.sub) {
    return null
  }

  return data.claims.sub
}
