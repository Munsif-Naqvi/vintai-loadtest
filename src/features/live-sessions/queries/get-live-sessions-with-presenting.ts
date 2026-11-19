import type { SupabaseClient } from '@supabase/supabase-js'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import type { PublicLiveSessionSummary } from './get-public-live-sessions'

interface PresentingInfo {
  title: string
  price: number
}

// Defined here (this function's own return type), not in
// live-discovery-sections.tsx — that component now imports this type
// instead of declaring its own copy, keeping the dependency direction
// query -> component's props, not the reverse.
export interface LiveSessionWithPresenting {
  id: string
  title: string
  availability: PublicLiveSessionSummary['availability']
  presenting: PresentingInfo | null
  // How many are watching, from the live rooms (attached by the page;
  // see withViewerCounts). Absent or null: not shown.
  viewerCount?: number | null
}

// Refinement 9 (2026-08-28): extracted from the live discovery page's own
// inline composition so the homepage's smaller "Live & Upcoming" preview
// (see (marketplace)/page.tsx) can reuse the exact same "now presenting"
// lookup instead of a second copy of it — the live discovery page itself
// now calls this too, with identical behavior/output to before. Not a
// new query: getActivePresentation and getPublishedListingById are the
// same existing reads the reseller watch page already composes this
// same way; this only names that composition so two pages can share it.
// A session with no active presentation, or whose presented listing
// can't be resolved, honestly shows "Nothing presenting yet" rather than
// fabricating an item.
export async function getLiveSessionsWithPresenting(
  supabase: SupabaseClient,
  sessions: PublicLiveSessionSummary[]
): Promise<LiveSessionWithPresenting[]> {
  return Promise.all(
    sessions.map(async (session) => {
      const activePresentation = await getActivePresentation(supabase, session.id)
      if (!activePresentation) {
        return { id: session.id, title: session.title, availability: session.availability, presenting: null }
      }

      const listing = await getPublishedListingById(supabase, activePresentation.listing_id)
      return {
        id: session.id,
        title: session.title,
        availability: session.availability,
        presenting: listing ? { title: listing.title, price: listing.price } : null,
      }
    })
  )
}
