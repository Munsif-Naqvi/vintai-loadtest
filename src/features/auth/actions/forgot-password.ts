'use server'

import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { forgotPasswordSchema } from '../validation/forgot-password'
import type { ForgotPasswordResult } from '../types'

// Origin header first; the host/x-forwarded-proto fallback covers proxies
// that strip it, without hardcoding a site URL.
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

// Supabase's resetPasswordForEmail() handles tokens, expiry and email.
// The link goes through /auth/callback with next=/reset-password.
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

  // Errors here are operational (rate limits, config). The response must
  // not vary or it becomes an enumeration signal, so only log.
  if (error) {
    console.error('resetPasswordForEmail failed:', error)
  }

  return { success: true }
}
