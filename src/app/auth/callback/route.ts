import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Coordinates exactly one thing: exchange Supabase's authorization code
// for a session, then redirect. No profile loading, no role checks, no
// route protection — those are separate concerns.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')

  if (!code) {
    return NextResponse.redirect(
        new URL('/sign-in?error=auth_callback_failed', request.url)
    )
}

const supabase = await createClient()

const { error } = await supabase.auth.exchangeCodeForSession(code)

if (error) {
    return NextResponse.redirect(
        new URL('/sign-in?error=auth_callback_failed', request.url)
    )
}

return NextResponse.redirect(
    new URL('/sign-in', request.url)
)
}