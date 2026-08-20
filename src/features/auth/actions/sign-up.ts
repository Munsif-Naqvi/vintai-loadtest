'use server'

import { createClient } from '@/lib/supabase/server'
import { signUpSchema } from '../validation/sign-up'
import type { AuthResult } from '../types'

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
    return { success: false, error: error.message }
  }

  // Supabase omits the session when email confirmation is required (project
  // setting), and includes it when the user is signed in immediately.
  return { success: true, requiresEmailVerification: data.session === null }
}