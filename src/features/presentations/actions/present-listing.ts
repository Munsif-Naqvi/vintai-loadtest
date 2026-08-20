'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateLiveSessionResult } from '@/features/live-sessions/types'

// Bound with the target liveSessionId and listingId via
// .bind(null, liveSessionId, listingId) at the call site.
//
// The role/verification checks below are the same friendly, early
// rejection every other lifecycle action performs before attempting a
// mutation. The actual atomicity and ownership/status enforcement for the
// switch itself lives in the present_listing() Postgres function (see
// migrations) — ending the current active Presentation and creating the
// new one happen inside that single function call, which is what makes
// the switch atomic. This action does not perform two separate Supabase
// calls to end-then-create.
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
 
  const profile = await getProfileById(supabase, user.id)
 
  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }
 
  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can present listings.' }
  }
 
  if (profile.supplier_verification_status !== 'Verified') {
    return {
      success: false,
      error: 'Your supplier account must be verified before presenting a listing.',
    }
  }
 
  const { error } = await supabase.rpc('present_listing', {
    p_live_session_id: liveSessionId,
    p_listing_id: listingId,
  })
 
  if (error) {
    // present_listing() raises for: session not owned/not found, session
    // not Live, listing not owned/not found/not currently presentable
    // (Draft/Archived). All collapse to one generic message rather than
    // surfacing the raw exception text.
    return {
      success: false,
      error:
        'This listing could not be presented. The live session may not be live, the listing may not be yours, or it may not currently be publicly presentable.',
    }
  }
 
  revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)
 
  return { success: true }
}
