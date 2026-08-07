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
): Promise<AuthResult> 

{
  const parsed = signUpSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
    role: formData.get('role'),
  })

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid sign-up details.',
    }
  }

  const { email, password, role } = parsed.data
  
  const supabase = await createClient()

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        role,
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