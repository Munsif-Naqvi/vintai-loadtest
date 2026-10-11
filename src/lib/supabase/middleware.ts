import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { authorizeRoute } from '@/features/auth/routing/authorize-route'
import { getPostAuthRoute } from '@/features/auth/routing/get-post-auth-route'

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

  // Do not remove this call — it refreshes the auth token by revalidating
  // the session with the Supabase Auth server, and is also the source of
  // truth used for the checks below.
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (isProtectedPath(request.nextUrl.pathname)) {
    if (!user) {
      return NextResponse.redirect(new URL('/sign-in', request.url))
    }

    // getCurrentUserProfile() needs next/headers cookies(), unavailable
    // in middleware, so use the underlying query with this client.
    const profile = await getProfileById(supabase, user.id)

    if (!profile) {
  throw new Error(
    `Authenticated user has no business profile: ${user.id}`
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