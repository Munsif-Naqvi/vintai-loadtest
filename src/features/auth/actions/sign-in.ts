'use server'

import { createClient } from '@/lib/supabase/server'
import { signInSchema } from '../validation/sign-in'
import type { AuthResult } from '../types'

// Mirrors sign-up.ts's structure: parse FormData, validate, call the
// corresponding Supabase Auth method, return AuthResult. Authenticates an
// existing identity — no public.users row is created or read here.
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

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    return { success: false, error: error.message }
  }

  // AuthResult's success branch is shared with sign-up, so this field is
  // reused rather than reshaping the type for this flow. In practice
  // signInWithPassword returns a session whenever it doesn't error, so
  // this will normally be false.
  return { success: true, requiresEmailVerification: data.session === null }
}