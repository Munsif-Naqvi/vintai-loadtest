'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { CreateLiveSessionResult } from '@/features/live-sessions/types'
import { presentListingCore } from '../server/present-listing-core'

// Bound with liveSessionId and listingId via .bind() at the call site.
// The rules, the switch and telling viewers are in presentListingCore,
// shared with the mobile route.
export async function presentListing(
  liveSessionId: string,
  listingId: string,
  _previousState: CreateLiveSessionResult | null,
  _formData: FormData
): Promise<CreateLiveSessionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to present a listing.' }
  }

  const result = await presentListingCore({ supabase, user }, liveSessionId, listingId)
  if (!result.success) return result

  revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)
  return { success: true }
}
