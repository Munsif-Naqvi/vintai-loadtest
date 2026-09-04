'use server'

import { createClient } from '@/lib/supabase/server'
import { changePasswordSchema } from '../validation/change-password'
import type { ProfileUpdateResult } from '../types'

// Uses Supabase Auth's own updateUser({ password }) — no custom
// password/token logic. updateUser() alone does not verify the caller
// actually knows the current password (it only requires an existing
// session), so "require the current password" is enforced explicitly
// here: signInWithPassword() is called first, exactly as sign-in.ts
// itself does, and only re-confirms an identity the caller already
// holds a session for — it doesn't create a separate/new session.
export async function changePassword(
  _previousState: ProfileUpdateResult | null,
  formData: FormData
): Promise<ProfileUpdateResult> {
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get('currentPassword'),
    newPassword: formData.get('newPassword'),
    confirmNewPassword: formData.get('confirmNewPassword'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid password details.',
    }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user || !user.email) {
    return { success: false, error: 'You must be signed in to change your password.' }
  }

  const { currentPassword, newPassword } = parsed.data

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  })

  if (verifyError) {
    return { success: false, error: 'Current password is incorrect.' }
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })

  if (updateError) {
    return { success: false, error: updateError.message }
  }

  return { success: true }
}
