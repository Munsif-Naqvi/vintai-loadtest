import type { SupabaseClient } from '@supabase/supabase-js'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { liveSessionTag, PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'
import { publishAfterResponse, publishPresentationToRoom, savedAt } from '@/features/live-sessions/realtime/live-room'

export type PresentListingCoreResult =
  | { success: true; presentationId: string | null }
  | { success: false; error: string }

export const PRESENT_REFUSED_MESSAGE =
  'This listing could not be presented. The live session may not be live, the listing may not be yours, or it may not currently be publicly presentable.'

// Shared item switch for the web Server Action (actions/present-listing.ts)
// and the mobile route (POST /api/mobile/live-sessions/:id/present). The
// caller authenticates first and passes a client acting as that user
// (cookie or Bearer) plus the validated user.
//
// The checks below are an early, friendly rejection; present_listing()
// ends the current presentation and starts the new one atomically and
// enforces ownership and status. Only after it succeeds: the cached
// browsing pages are refreshed and the session's live room is told
// (after the response, see publishAfterResponse).
// Mobile must switch items through this, never the RPC directly: viewers
// would not be told.
export async function presentListingCore(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  liveSessionId: string,
  listingId: string
): Promise<PresentListingCoreResult> {
  const { supabase, user } = ctx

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
    return { success: false, error: PRESENT_REFUSED_MESSAGE }
  }
  const at = savedAt()

  // "Presenting now" on the cached browsing pages changed.
  refreshPublicData(PUBLIC_TAGS.live, liveSessionTag(liveSessionId))

  // Tell every viewer through the session's live room: the item, its
  // details and the upcoming list, in one message, sent just after the
  // supplier gets their answer.
  const presentationId = (Array.isArray(data) ? data[0]?.presentation_id : undefined) as string | undefined
  if (presentationId) {
    await publishAfterResponse('presentation', liveSessionId, () =>
      publishPresentationToRoom(liveSessionId, { presentationId, listingId }, at)
    )
  }
  return { success: true, presentationId: presentationId ?? null }
}
