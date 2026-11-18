'use server'

import { revalidatePath } from 'next/cache'
import { publishUpcomingToRoom, safely } from '../realtime/live-room'
import { createClient } from '@/lib/supabase/server'

export type SelectListingResult = { success: true } | { success: false; error: string }

// RLS (live_session_selected_listings_insert_own) is the real check:
// session and listing ownership, and listing Published. The auth check
// here is just a fast fail.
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

  const { error } = await supabase
    .from('live_session_selected_listings')
    .insert({ live_session_id: liveSessionId, listing_id: listingId })

  if (error) {
    // Not yours, not Published, or already selected: one message, no
    // leaking which.
    return {
      success: false,
      error: 'This listing could not be added to your selection.',
    }
  }

  revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)
  // Viewers' upcoming list, through the session's live room.
  await safely('upcoming list', liveSessionId, () => publishUpcomingToRoom(liveSessionId))

  return { success: true }
}

// RLS (live_session_selected_listings_delete_own) enforces ownership.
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

  const { error } = await supabase
    .from('live_session_selected_listings')
    .delete()
    .eq('live_session_id', liveSessionId)
    .eq('listing_id', listingId)

  if (error) {
    return {
      success: false,
      error: 'This listing could not be removed from your selection.',
    }
  }

  revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)
  // Viewers' upcoming list, through the session's live room.
  await safely('upcoming list', liveSessionId, () => publishUpcomingToRoom(liveSessionId))

  return { success: true }
}