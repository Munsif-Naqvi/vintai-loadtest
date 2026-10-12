import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Allowlisted so a crafted `next` can't redirect elsewhere.
const ALLOWED_NEXT_PATHS = new Set(['/sign-in', '/reset-password'])

function resolveNext(request: NextRequest): string {
  const next = request.nextUrl.searchParams.get('next')
  return next && ALLOWED_NEXT_PATHS.has(next) ? next : '/sign-in'
}

// Exchanges Supabase's auth code for a session, then redirects. Default
// destination is /sign-in (email confirmation). forgotPassword() sets
// next=/reset-password, which also receives exchange errors so that page
// can offer a new link.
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