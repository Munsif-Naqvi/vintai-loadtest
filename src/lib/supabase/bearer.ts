import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

// Bearer-token auth for /api/mobile/* route handlers (docs/mobile/
// architecture.md § F). The web keeps cookie auth via ./server.ts; this
// is the mobile app's equivalent, not a replacement.
//
// Identity comes only from the token as validated by the Supabase Auth
// server (getUser(token)), never from request bodies or unverified JWT
// claims. The returned client sends the same token to PostgREST and
// Storage, so RLS runs as that user. Anon key only: never the service
// role.

export interface BearerContext {
  supabase: SupabaseClient
  user: User
}

export type BearerResult =
  | { ok: true; ctx: BearerContext }
  | { ok: false; reason: 'missing_token' | 'invalid_token'; response: NextResponse }

// Exactly "Bearer <token>": one space, no whitespace inside the token.
const BEARER_PATTERN = /^Bearer ([^\s]+)$/

function unauthorized(reason: 'missing_token' | 'invalid_token'): BearerResult {
  const response = NextResponse.json(
    {
      error: {
        code: 'unauthenticated',
        message: reason === 'missing_token' ? 'Authentication required.' : 'Invalid or expired session.',
      },
    },
    { status: 401 }
  )
  response.headers.set('WWW-Authenticate', 'Bearer')
  response.headers.set('Cache-Control', 'no-store')
  return { ok: false, reason, response }
}

export async function getBearerContext(request: Request): Promise<BearerResult> {
  const match = BEARER_PATTERN.exec(request.headers.get('authorization') ?? '')

  if (!match) {
    return unauthorized('missing_token')
  }

  const token = match[1]

  // A fresh client per request: it carries this caller's token, so it
  // must never be cached or shared across requests.
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  )

  // Validated by the Auth server: rejects expired, malformed and
  // signed-out (revoked-session) tokens.
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token)

  if (error || !user) {
    return unauthorized('invalid_token')
  }

  return { ok: true, ctx: { supabase, user } }
}
