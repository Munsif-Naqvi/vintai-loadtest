'use server'

import { createClient } from '@/lib/supabase/server'
import { getBroadcastConnectionCore } from '../server/broadcast-connection-core'
import type { BroadcastConnectionInfo } from '../types'

// Like getLiveSessionIngest but returns only the WHIP URL, never RTMP
// credentials. Called directly by the browser broadcaster, not as a
// form action. Cookie auth only; verification, ownership, the Live check
// and the Cloudflare lookup live in getBroadcastConnectionCore(), shared
// with the mobile route.
export async function getBroadcastConnectionInfo(
  sessionId: string
): Promise<BroadcastConnectionInfo> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to broadcast.' }
  }

  return getBroadcastConnectionCore({ supabase, user }, sessionId)
}
