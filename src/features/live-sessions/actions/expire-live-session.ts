'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { expireLiveSessionCore, type ExpireLiveSessionResult } from '../server/expire-live-session-core'

export type { ExpireLiveSessionResult } from '../server/expire-live-session-core'

// Triggered by LiveSessionCountdown's local timer. Cookie auth and cache
// revalidation only; the RPC (which re-checks the deadline against server
// time), viewer broadcast and Cloudflare cleanup live in
// expireLiveSessionCore(), shared with the mobile route. No role check:
// it can only expire a session that's already past its deadline.
export async function expireLiveSessionIfDue(sessionId: string): Promise<ExpireLiveSessionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { expired: false }
  }

  const result = await expireLiveSessionCore({ supabase }, sessionId)

  if (result.expired) {
    revalidatePath('/supplier/live-sessions')
    revalidatePath(`/supplier/live-sessions/${sessionId}/present`)
  }

  return result
}
