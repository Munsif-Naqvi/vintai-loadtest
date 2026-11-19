'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { deselectListingCore, selectListingCore, type SelectListingResult } from '../server/upcoming-selection-core'

export type { SelectListingResult }

// The rules and telling viewers are in upcoming-selection-core, shared
// with the mobile routes. The auth check here is just a fast fail.
export async function selectListingForLiveSession(
  liveSessionId: string,
  listingId: string
): Promise<SelectListingResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to do this.' }
  }

  const result = await selectListingCore({ supabase, user }, liveSessionId, listingId)
  if (result.success) revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)
  return result
}

export async function deselectListingForLiveSession(
  liveSessionId: string,
  listingId: string
): Promise<SelectListingResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to do this.' }
  }

  const result = await deselectListingCore({ supabase, user }, liveSessionId, listingId)
  if (result.success) revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)
  return result
}
