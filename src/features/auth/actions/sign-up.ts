'use server'

import { createClient } from '@/lib/supabase/server'
import { signUpSchema } from '../validation/sign-up'
import type { AuthResult } from '../types'

const EXISTING_ACCOUNT_MESSAGE = 'An account with this email already exists. Sign in instead.'

// Refinement 8 (2026-08-28): GoTrue's own documented, non-enumerating
// signal for "signUp() was called with an email that's already
// registered and confirmed, while Confirm email is disabled" — a real
// HTTP error, not an obfuscated success. 'user_already_exists' and
// 'email_exists' are both real GoTrue error codes (see
// @supabase/auth-js's error-codes.ts); checked by code, not by matching
// the human-readable message text, since messages aren't a stable
// contract. No new identity-lookup mechanism — this only reads a field
// signUp()'s own response already carries.
function isDuplicateAccountErrorCode(code: string | undefined): boolean {
  return code === 'user_already_exists' || code === 'email_exists'
}

// Creates the Supabase Auth identity only. The corresponding public.users
// business profile row is created separately by the existing
// on_auth_user_created database trigger, which reads `role` back out of
// raw_user_meta_data — it is not created here.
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
        // Read by handle_new_user() (see the accompanying migration) to
        // populate public.users.display_name at row-creation time —
        // this is the only path display_name takes into the database at
        // signup; nothing writes to public.users directly here.
        display_name: displayName,
      },
    },
  })

  if (error) {
    // Confirm email disabled: GoTrue rejects a duplicate signup outright
    // with this error, rather than the obfuscated-success path below.
    // One VintAI account per email, regardless of role — the generic
    // message never says which role the existing account has.
    if (isDuplicateAccountErrorCode(error.code)) {
      return { success: false, error: EXISTING_ACCOUNT_MESSAGE, accountExists: true }
    }

    return { success: false, error: error.message }
  }

  // Confirm email enabled: signUp() for an email that already belongs to
  // a CONFIRMED account does not error at all — GoTrue deliberately
  // returns an HTTP 200 with an obfuscated user object instead, so the
  // error/success split itself can't be used to enumerate accounts (see
  // supabase.auth.signUp()'s own doc comment: "you may get back an error
  // message that attempts to hide this information"). No new identity
  // (and no auth.users row, so no on_auth_user_created trigger fire, so
  // no duplicate public.users profile) is actually created in this case
  // — the tell is `identities` coming back empty, since a genuinely new
  // signup always has exactly one (the email/password identity just
  // created). Same generic, role-blind message as the error path above.
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { success: false, error: EXISTING_ACCOUNT_MESSAGE, accountExists: true }
  }

  // Supabase omits the session when email confirmation is required (project
  // setting), and includes it when the user is signed in immediately.
  return { success: true, requiresEmailVerification: data.session === null }
}