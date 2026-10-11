'use server'

import { createClient } from '@/lib/supabase/server'
import { signUpSchema } from '../validation/sign-up'
import type { AuthResult } from '../types'

const EXISTING_ACCOUNT_MESSAGE = 'An account with this email already exists. Sign in instead.'

// GoTrue's error codes for an already-registered email (when Confirm
// email is off). Matched by code, since messages aren't a stable contract.
function isDuplicateAccountErrorCode(code: string | undefined): boolean {
  return code === 'user_already_exists' || code === 'email_exists'
}

// Creates the auth identity only; the on_auth_user_created trigger
// creates the public.users row from raw_user_meta_data.
export async function signUp(
  _previousState: AuthResult | null,
  formData: FormData
): Promise<AuthResult> {
  const parsed = signUpSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
    role: formData.get('role'),
    displayName: formData.get('displayName'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid sign-up details.',
    }
  }

  const { email, password, role, displayName } = parsed.data

  const supabase = await createClient()

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        role,
        // handle_new_user() copies this into public.users.display_name.
        display_name: displayName,
      },
    },
  })

  if (error) {
    // Confirm email off: duplicates error outright. One account per
    // email; the message never reveals the existing role.
    if (isDuplicateAccountErrorCode(error.code)) {
      return { success: false, error: EXISTING_ACCOUNT_MESSAGE, accountExists: true }
    }

    return { success: false, error: error.message }
  }

  // Confirm email on: a duplicate returns 200 with an obfuscated user
  // (to prevent enumeration) and creates nothing. Empty `identities` is
  // the tell. Same role-blind message.
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { success: false, error: EXISTING_ACCOUNT_MESSAGE, accountExists: true }
  }

  // Supabase omits the session when email confirmation is required (project
  // setting), and includes it when the user is signed in immediately.
  return { success: true, requiresEmailVerification: data.session === null }
}