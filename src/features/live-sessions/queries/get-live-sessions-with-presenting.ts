import type { SupabaseClient } from '@supabase/supabase-js'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import type { PublicLiveSessionSummary } from './get-public-live-sessions'

interface PresentingInfo {
  title: string
  price: number
}

export interface LiveSessionWithPresenting {
  id: string
  title: string
  presenting: PresentingInfo | null
}

// Shared "now presenting" lookup for the live discovery page and the
// homepage preview. Sessions with nothing resolvable show "Nothing
// presenting yet".
export async function getLiveSessionsWithPresenting(
  supabase: SupabaseClient,
  sessions: PublicLiveSessionSummary[]
): Promise<LiveSessionWithPresenting[]> {
  return Promise.all(
    sessions.map(async (session) => {
      const activePresentation = await getActivePresentation(supabase, session.id)
      if (!activePresentation) {
        return { id: session.id, title: session.title, presenting: null }
      }

      const listing = await getPublishedListingById(supabase, activePresentation.listing_id)
      return {
        id: session.id,
        title: session.title,
        presenting: listing ? { title: listing.title, price: listing.price } : null,
      }
    })
  )
}
