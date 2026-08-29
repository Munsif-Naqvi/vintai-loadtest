import { createClient } from '@/lib/supabase/server'
import { getPublishedListings } from '@/features/listings/queries/get-published-listings'
import { getPublishedListingCovers } from '@/features/listings/queries/get-published-listing-covers'
import { ListingGrid } from '@/features/listings/components/listing-grid'

const STORAGE_BUCKET = 'listing-media'

// Refinement 9 (2026-08-28): the full listings catalogue, moved here
// verbatim from what was previously the homepage (`/`, the (marketplace)
// route group) — that route now shows only a small discovery preview
// with a "Browse Listings" link to this page (see that page's own
// comment). getPublishedListings/getPublishedListingCovers and every
// line of composition below are otherwise byte-for-byte unchanged: same
// status filter (Published + OutOfStock), same public column list, same
// RLS backstop, same ordering, no `limit` argument passed here.
//
// Public route: not under /supplier/* or /reseller/*, so the Proxy's
// authentication boundary does not apply here, and this page does not
// depend on the current user or session in any way.
export default async function ListingsPage() {
  const supabase = await createClient()

  const [listings, covers] = await Promise.all([
    getPublishedListings(supabase),
    getPublishedListingCovers(supabase),
  ])

  // listing_id -> public cover URL. Built once here; the card below
  // just does a lookup, no per-card query. Note: getPublishedListingCovers
  // only returns covers for listings.status = 'Published' — an
  // OutOfStock listing will have no entry here even if it genuinely has
  // a cover photo, which is a pre-existing data-layer inconsistency, not
  // something introduced or fixed by this move.
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-xl font-bold">Listings</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Every published item across VintAI's suppliers.
      </p>
      <ListingGrid listings={listings} coverUrlByListingId={coverUrlByListingId} />
    </div>
  )
}
