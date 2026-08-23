'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export type SelectListingResult = { success: true } | { success: false; error: string }

// The actual authorization/eligibility enforcement is entirely inside
// live_session_selected_listings_insert_own (RLS: session ownership AND
// listing ownership AND listing must be Published) — this action's own
// auth check is a fast-fail UX nicety, not the security boundary. A
// direct .insert() call, not an RPC — matches presentations' own
// convention for its simple mutations (see the migration's comment for
// the full reasoning on why this doesn't need RPC machinery).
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
    // Covers: not your session, not your listing, listing isn't
    // Published, or it's already selected (a duplicate insert hits the
    // primary key and fails) — collapsed into one message rather than
    // leaking which case it was, matching this project's established
    // convention elsewhere.
    return {
      success: false,
      error: 'This listing could not be added to your selection.',
    }
  }

  revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)

  return { success: true }
}

// Same reasoning as above — direct .delete() call, RLS
// (live_session_selected_listings_delete_own) is the actual
// enforcement.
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

  return { success: true }
}