import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { z } from 'zod'

// Shared plumbing for the /api/mobile/* route handlers (docs/mobile/
// api-contract.md § Conventions). Routes stay thin: authenticate (Bearer),
// validate the path/body shape, call a shared core, and serialize an
// allowlisted response. Business rules live only in the cores and RPCs.

export type MobileErrorCode = 'invalid' | 'forbidden' | 'not_found' | 'conflict' | 'internal' | 'upstream'

const STATUS: Record<MobileErrorCode, number> = {
  invalid: 400,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  internal: 500,
  upstream: 502,
}

// Every mobile response, success or error, is uncacheable.
export function mobileJson(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

// { error: { code, message } } plus any documented extra fields.
export function mobileError(
  code: MobileErrorCode,
  message: string,
  extra: Record<string, unknown> = {}
): NextResponse {
  return mobileJson({ error: { code, message }, ...extra }, STATUS[code])
}

// A core failure message -> status table. Cores return the existing web
// error strings rather than codes, so each route lists the ones it can
// get; anything unlisted falls back to the route's stated default.
export type ErrorTable = ReadonlyArray<readonly [string | RegExp, MobileErrorCode]>

export function errorFromMessage(message: string, table: ErrorTable, fallback: MobileErrorCode): NextResponse {
  const match = table.find(([pattern]) => (typeof pattern === 'string' ? pattern === message : pattern.test(message)))
  return mobileError(match ? match[1] : fallback, message)
}

// Messages every supplier/reseller core shares for profile, role and
// verification rejections.
export const PROFILE_ERRORS: ErrorTable = [
  ['No business profile found for this account.', 'forbidden'],
  [/^Only (suppliers|resellers) can /, 'forbidden'],
  [/must be verified/, 'forbidden'],
]

const idSchema = z.uuid()

// Path ids are UUIDs; anything else is rejected before any lookup.
export async function readId<K extends string>(
  params: Promise<Record<K, string>>,
  key: K
): Promise<{ ok: true; id: string } | { ok: false; response: NextResponse }> {
  const value = (await params)[key]
  return idSchema.safeParse(value).success
    ? { ok: true, id: value }
    : { ok: false, response: mobileError('invalid', `Invalid ${key}.`) }
}

// A JSON object body; malformed JSON or a non-object is a 400.
export async function readJsonObject(
  request: Request
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return { ok: false, response: mobileError('invalid', 'Request body must be JSON.') }
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, response: mobileError('invalid', 'Request body must be a JSON object.') }
  }
  return { ok: true, body: body as Record<string, unknown> }
}

// Anon-key client for the one public route (playback): the same access a
// signed-out web visitor has, scoped by public RLS.
export function createAnonClient(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
