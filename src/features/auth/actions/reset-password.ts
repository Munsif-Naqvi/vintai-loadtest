'use server'

import { createClient } from '@/lib/supabase/server'
import { resetPasswordSchema } from '../validation/reset-password'
import type { ResetPasswordResult } from '../types'

const INVALID_SESSION_MESSAGE =
  'Your reset link is invalid or has expired. Request a new one.'

// Uses Supabase Auth's own updateUser({ password }) against the
// recovery session /auth/callback already established (via
// exchangeCodeForSession) when the user clicked their reset link — no
// custom token, no separate verification step here.
export async function resetPassword(
  _previousState: ResetPasswordResult | null,
  formData: FormData
): Promise<ResetPasswordResult> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid password.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // No session here means the recovery link that would have created one
  // was never valid, already used, or has expired — Supabase enforces
  // all of that itself; this is only reading its result. The reset-
  // password PAGE also checks this before rendering the form at all, so
  // this branch mainly guards a session that expired between page load
  // and submission.
  if (!user) {
    return { success: false, error: INVALID_SESSION_MESSAGE, invalidSession: true }
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })

  if (error) {
    return { success: false, error: error.message }
  }

  // Supabase upgrades the recovery session into a full session on a
  // successful password update. Signing out immediately afterward is
  // deliberate — this refinement explicitly requires landing the user
  // back on Sign In, not carrying them straight into a dashboard.
  await supabase.auth.signOut()

  return { success: true }
}
