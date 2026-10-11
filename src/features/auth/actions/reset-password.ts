'use server'

import { createClient } from '@/lib/supabase/server'
import { resetPasswordSchema } from '../validation/reset-password'
import type { ResetPasswordResult } from '../types'

const INVALID_SESSION_MESSAGE =
  'Your reset link is invalid or has expired. Request a new one.'

// Updates the password on the recovery session /auth/callback created.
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

  // No session: the link was invalid, used or expired (the page checks
  // too; this covers expiry between load and submit).
  if (!user) {
    return { success: false, error: INVALID_SESSION_MESSAGE, invalidSession: true }
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })

  if (error) {
    return { success: false, error: error.message }
  }

  // Sign out so the user lands back on Sign In rather than a dashboard.
  await supabase.auth.signOut()

  return { success: true }
}
