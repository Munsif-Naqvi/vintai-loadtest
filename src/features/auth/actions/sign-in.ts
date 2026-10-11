'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { signInSchema } from '../validation/sign-in'
import { getPostAuthRoute } from '../routing/get-post-auth-route'
import type { AuthResult } from '../types'

// redirect() works by throwing NEXT_REDIRECT; the try/catch must rethrow
// it or the redirect never happens.
function isNextRedirectError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof (error as { digest?: unknown }).digest === 'string' &&
    (error as { digest: string }).digest.startsWith('NEXT_REDIRECT')
  )
}

// On success: session -> getCurrentUserProfile() -> getPostAuthRoute()
// decides where to go.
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

    // Includes getPostAuthRoute()'s deliberate throw for the impossible
    // Supplier + NotApplied state; logged instead of crashing the action.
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