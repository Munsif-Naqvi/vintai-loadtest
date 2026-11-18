'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CreateLiveSessionResult } from '@/features/live-sessions/types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'
import { publishPresentationToRoom, safely } from '@/features/live-sessions/realtime/live-room'

// Bound with liveSessionId and listingId via .bind() at the call site.
// The checks below are an early, friendly rejection; present_listing()
// ends the current presentation and starts the new one atomically and
// enforces ownership and status.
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
 
  const { data, error } = await supabase.rpc('present_listing', {
    p_live_session_id: liveSessionId,
    p_listing_id: listingId,
  })
 
  if (error) {
    // Not owned, not Live, or listing not presentable: one generic message.
    return {
      success: false,
      error:
        'This listing could not be presented. The live session may not be live, the listing may not be yours, or it may not currently be publicly presentable.',
    }
  }
 
  revalidatePath(`/supplier/live-sessions/${liveSessionId}/present`)
 
  // "Presenting now" on the cached browsing pages changed.
  refreshPublicData(PUBLIC_TAGS.live)

  // Tell every viewer through the session's live room: the item, its
  // details and the upcoming list, in one message.
  const presentationId = (Array.isArray(data) ? data[0]?.presentation_id : undefined) as string | undefined
  if (presentationId) {
    await safely('presentation', liveSessionId, () =>
      publishPresentationToRoom(liveSessionId, { presentationId, listingId })
    )
  }
  return { success: true }
}
