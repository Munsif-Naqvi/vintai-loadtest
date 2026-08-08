'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { AuthResult } from '../types'

// Mirrors sign-in.ts/sign-up.ts's structure: create the server client,
// call the corresponding Supabase Auth method, return AuthResult on
// failure. No FormData to parse here — logout takes no input. Terminates
// the session only: no profile loading, no role/verification checks, no
// writes to public.users.
export async function logout(): Promise<AuthResult> {
  const supabase = await createClient()

  const { error } = await supabase.auth.signOut()

  if (error) {
    return { success: false, error: error.message }
  }

  redirect('/sign-in')
}