import type { SupabaseClient } from '@supabase/supabase-js'
import { publishAfterResponse, publishUpcomingToRoom, savedAt } from '../realtime/live-room'
import { liveSessionTag, refreshPublicData } from '@/lib/cache/public-cache'

export type SelectListingResult = { success: true } | { success: false; error: string }

export const SELECT_REFUSED_MESSAGE = 'This listing could not be added to your selection.'
export const DESELECT_FAILED_MESSAGE = 'This listing could not be removed from your selection.'

type Ctx = { supabase: SupabaseClient; user: { id: string } }

// Upcoming-list changes shared by the web actions and the mobile routes.
// RLS is the real check (session and listing ownership; listing Published
// or OutOfStock). The live room is told after each change; mobile must use
// this, not the table, or viewers aren't told.
export async function selectListingCore({ supabase }: Ctx, liveSessionId: string, listingId: string): Promise<SelectListingResult> {
  const { error } = await supabase
    .from('live_session_selected_listings')
    .insert({ live_session_id: liveSessionId, listing_id: listingId })

  if (error) {
    // Not yours, not Published, or already selected: one message, no
    // leaking which.
    return { success: false, error: SELECT_REFUSED_MESSAGE }
  }

  const at = savedAt()
  // The watch page's upcoming list (cached per session).
  refreshPublicData(liveSessionTag(liveSessionId))
  await publishAfterResponse('upcoming list', liveSessionId, () => publishUpcomingToRoom(liveSessionId, at))
  return { success: true }
}

// Removing something not selected (or not yours) isn't an error: no row matches.
export async function deselectListingCore({ supabase }: Ctx, liveSessionId: string, listingId: string): Promise<SelectListingResult> {
  const { error } = await supabase
    .from('live_session_selected_listings')
    .delete()
    .eq('live_session_id', liveSessionId)
    .eq('listing_id', listingId)

  if (error) {
    return { success: false, error: DESELECT_FAILED_MESSAGE }
  }

  const at = savedAt()
  // The watch page's upcoming list (cached per session).
  refreshPublicData(liveSessionTag(liveSessionId))
  await publishAfterResponse('upcoming list', liveSessionId, () => publishUpcomingToRoom(liveSessionId, at))
  return { success: true }
}
