'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserProfile } from '@/features/auth/queries/get-current-user-profile'
import { signInSchema } from '../validation/sign-in'
import { getPostAuthRoute } from '../routing/get-post-auth-route'
import type { AuthResult } from '../types'

// Next.js implements redirect() by throwing an internal control-flow
// error tagged with a "NEXT_REDIRECT" digest. A try/catch around
// getPostAuthRoute()/redirect() would otherwise swallow that and prevent
// the redirect from ever happening, so it must be detected and rethrown
// rather than treated as a failure.
function isNextRedirectError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof (error as { digest?: unknown }).digest === 'string' &&
    (error as { digest: string }).digest.startsWith('NEXT_REDIRECT')
  )
}

// Mirrors sign-up.ts's structure: parse FormData, validate, call the
// corresponding Supabase Auth method, return AuthResult. On success, this
// action also orchestrates the post-auth handoff — Supabase establishes
// the session, getCurrentUserProfile() retrieves the business profile,
// and getPostAuthRoute() decides the destination; this function only
// coordinates those three, it doesn't reimplement any of them.
export async function signIn(
  _previousState: AuthResult | null,
  formData: FormData
): Promise<AuthResult> {
  const parsed = signInSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid sign-in details.',
    }
  }

  const { email, password } = parsed.data

  const supabase = await createClient()

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    return { success: false, error: error.message }
  }

  try {
    const profile = await getCurrentUserProfile()

    if (!profile) {
      return { success: false, error: 'No business profile found for this account.' }
    }

    redirect(getPostAuthRoute(profile))
  } catch (unexpectedError) {
    if (isNextRedirectError(unexpectedError)) {
      throw unexpectedError
    }

    // Includes getPostAuthRoute()'s intentional throw for the impossible
    // Supplier + NotApplied state — that invariant is preserved as-is;
    // this only prevents it (and any other unexpected failure here) from
    // surfacing as an unhandled Server Action crash.
    console.error(
      'Unexpected error during sign-in post-authentication orchestration:',
      unexpectedError
    )

    return {
      success: false,
      error: "We couldn't complete your sign-in. Please try again.",
    }
  }
}