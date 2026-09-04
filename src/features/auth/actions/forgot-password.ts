'use server'

import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { forgotPasswordSchema } from '../validation/forgot-password'
import type { ForgotPasswordResult } from '../types'

// Server Actions run as a same-origin POST from the browser, which
// reliably carries an Origin header — used first. The host/x-forwarded-
// proto fallback covers any proxy that strips it, without hardcoding an
// environment-specific site URL anywhere in the repo.
async function getOrigin(): Promise<string> {
  const headersList = await headers()
  const origin = headersList.get('origin')

  if (origin) {
    return origin
  }

  const host = headersList.get('host') ?? 'localhost:3000'
  const protocol = headersList.get('x-forwarded-proto') ?? 'https'

  return `${protocol}://${host}`
}

// Uses Supabase Auth's own resetPasswordForEmail() — no custom reset
// tokens, expiry, or email sending. The recovery link's 1-hour expiry
// and single-use enforcement are entirely Supabase's, not implemented
// here (see this refinement's final report for the corresponding
// dashboard setting).
//
// redirectTo routes the clicked link through the existing /auth/callback
// route (same code-exchange handler sign-up's email confirmation
// already relies on), with `next=/reset-password` so that route lands
// the user on the password-reset destination instead of its default
// /sign-in — see that route's own comment for how `next` is handled.
export async function forgotPassword(
  _previousState: ForgotPasswordResult | null,
  formData: FormData
): Promise<ForgotPasswordResult> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get('email'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Enter a valid email address.',
    }
  }

  const supabase = await createClient()
  const origin = await getOrigin()

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  })

  // resetPasswordForEmail() is deliberately silent about whether the
  // email belongs to an account — it does not error for "no such user".
  // Any error it does return is operational (rate limiting, project
  // misconfiguration), and the response to the client must not vary
  // based on it, or the response itself would become an enumeration
  // signal. Logged server-side only, for our own visibility.
  if (error) {
    console.error('resetPasswordForEmail failed:', error)
  }

  return { success: true }
}
