import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { authorizeRoute } from '@/features/auth/routing/authorize-route'
import { getPostAuthRoute } from '@/features/auth/routing/get-post-auth-route'
import { getSessionUserId } from './session-user'

// Orchestration only: refresh session -> auth check -> load profile ->
// authorizeRoute(), which holds all role/verification rules.
const PROTECTED_PATH_PREFIXES = ['/reseller', '/supplier']

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Do not remove this call — it refreshes the auth token (rewriting the
  // cookies above) and is the source of truth for the checks below. It
  // checks the token locally rather than asking Supabase Auth on every
  // request (see getSessionUserId).
  const userId = await getSessionUserId(supabase)

  if (isProtectedPath(request.nextUrl.pathname)) {
    if (!userId) {
      return NextResponse.redirect(new URL('/sign-in', request.url))
    }

    // getCurrentUserProfile() needs next/headers cookies(), unavailable
    // in middleware, so use the underlying query with this client.
    const profile = await getProfileById(supabase, userId)

    if (!profile) {
  throw new Error(
    `Authenticated user has no business profile: ${userId}`
  )
}

    const decision = authorizeRoute(profile, request.nextUrl.pathname)

    if (!decision.allowed) {
      return NextResponse.redirect(
        new URL(getPostAuthRoute(profile), request.url)
      )
    }
  }

  return supabaseResponse
}