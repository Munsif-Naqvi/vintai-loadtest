'use server'

import { createClient } from '@/lib/supabase/server'
import type { ResendConfirmationEmailResult } from '../types'

// Resends Supabase's signup confirmation email (resend({ type: 'signup' })).
// Supabase's rate-limit message is passed through as the error. Bound
// with the email via .bind(null, email) at the call site.
export async function resendConfirmationEmail(
  email: string,
  _previousState: ResendConfirmationEmailResult | null,
  _formData: FormData
): Promise<ResendConfirmationEmailResult> {
  const supabase = await createClient()

  const { error } = await supabase.auth.resend({ type: 'signup', email })

  if (error) {
    return { success: false, error: error.message }
  }

  return { success: true }
}
