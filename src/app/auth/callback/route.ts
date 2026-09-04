import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Only ever a same-origin path this app itself generates (sign-up's
// email-confirmation link omits `next` entirely; forgotPassword()'s
// reset link sets it to exactly '/reset-password' — see that action's
// own comment). Guarded anyway so this route can never be used to
// redirect somewhere else via a crafted `next` value.
const ALLOWED_NEXT_PATHS = new Set(['/sign-in', '/reset-password'])

function resolveNext(request: NextRequest): string {
  const next = request.nextUrl.searchParams.get('next')
  return next && ALLOWED_NEXT_PATHS.has(next) ? next : '/sign-in'
}

// Coordinates exactly one thing: exchange Supabase's authorization code
// for a session, then redirect. No profile loading, no role checks, no
// route protection — those are separate concerns.
//
// `next` lets a caller choose the post-exchange destination without this
// route knowing anything about why — sign-up's confirmation link never
// sets it, so that flow's behavior (always /sign-in, exactly as before
// this refinement) is completely unchanged. forgotPassword()'s recovery
// link is the only caller that sets it, to '/reset-password', so a
// successful password-reset code exchange lands there instead — and, on
// a failed exchange (invalid, expired, or already-used code), the error
// redirect also honors it, so that failure surfaces on the reset-password
// page itself (with its own "request a new link" state) rather than
// silently dropping the user on /sign-in.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  const next = resolveNext(request)

  if (!code) {
    return NextResponse.redirect(
      new URL(`${next}?error=auth_callback_failed`, request.url)
    )
  }

  const supabase = await createClient()

  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    return NextResponse.redirect(
      new URL(`${next}?error=auth_callback_failed`, request.url)
    )
  }

  return NextResponse.redirect(new URL(next, request.url))
}