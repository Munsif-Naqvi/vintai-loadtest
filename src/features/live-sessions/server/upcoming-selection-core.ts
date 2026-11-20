import type { SupabaseClient } from '@supabase/supabase-js'
import { publishAfterResponse, publishUpcomingToRoom, savedAt } from '../realtime/live-room'
import { liveSessionTag, refreshPublicData } from '@/lib/cache/public-cache'

export type SelectListingResult = { success: true } | { success: false; error: string }

export const SELECT_REFUSED_MESSAGE = 'This listing could not be added to your selection.'
export const DESELECT_FAILED_MESSAGE = 'This listing could not be removed from your selection.'

type Ctx = { supabase: SupabaseClient; user: { id: string } }

// Shared "upcoming listings" changes for the web Server Actions
// (actions/select-listing-for-live-session.ts) and the mobile routes
// (/api/mobile/live-sessions/:id/upcoming/:listingId). The caller
// authenticates first and passes a client acting as that user.
//
// RLS is the real check (live_session_selected_listings_insert_own:
// session and listing ownership, listing Published or OutOfStock;
// ..._delete_own: ownership). After a change, the session's live room is
// told so viewers' upcoming lists update. Mobile must change the
// selection through this, never the table directly: viewers would not be
// told.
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

// Removing a listing that isn't selected (or isn't yours) is not an
// error: RLS simply matches no row.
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
