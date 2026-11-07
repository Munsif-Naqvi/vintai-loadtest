'use server'

import { createClient } from '@/lib/supabase/server'
import { extendStartup, type ExtendBroadcastStartupResult } from '../server/extend-startup-core'

export type { StartupTimingState, ExtendBroadcastStartupResult } from '../server/extend-startup-core'

// The one-time 2-minute startup extension (see
// 20261012130000_broadcast_startup_extension.sql). Cookie auth only; the
// rules and the RPC live in extendStartup(), shared with the mobile route.
export async function extendBroadcastStartup(sessionId: string): Promise<ExtendBroadcastStartupResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, reason: 'unauthorized', error: 'You must be signed in to extend the startup window.', state: null }
  }

  return extendStartup({ supabase, user }, sessionId)
}
