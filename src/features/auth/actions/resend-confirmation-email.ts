'use server'

import { createClient } from '@/lib/supabase/server'
import type { ResendConfirmationEmailResult } from '../types'

// Resends the exact same signup-confirmation email Supabase Auth already
// sends on signUp() — no second/new email system, just the existing
// GoTrueClient.resend({ type: 'signup' }) method, the documented,
// built-in way to resend that one email. Supabase enforces its own
// server-side rate limit on this call; if hit, its error message (e.g.
// "For security purposes, you can only request this after N seconds")
// is surfaced through the same success===false branch as any other
// error here, not reinterpreted or suppressed. bound with the target
// email via .bind(null, email) at the call site, same convention as
// startLiveSession/endLiveSession being bound with a sessionId.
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
