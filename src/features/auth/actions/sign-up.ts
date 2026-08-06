'use server'

import { createClient } from '@/src/lib/supabase/server'
import type { AuthResult, SignUpInput } from '../types'

export async function signUp(input: SignUpInput): Promise<AuthResult> {
  const supabase = await createClient()

  const { error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: {
        role: input.role,
      },
    },
  })

  if (error) {
    return { success: false, error: error.message }
  }

  return { success: true, requiresEmailVerification: true }
}