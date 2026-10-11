import { createClient } from '@/lib/supabase/server'
import { getPublishedListings } from '@/features/listings/queries/get-published-listings'
import { getPublishedListingCovers } from '@/features/listings/queries/get-published-listing-covers'
import { ListingGrid } from '@/features/listings/components/listing-grid'

const STORAGE_BUCKET = 'listing-media'

// Full public listings catalogue (Published + OutOfStock). Doesn't
// depend on the current user.
export default async function ListingsPage() {
  const supabase = await createClient()

  const [listings, covers] = await Promise.all([
    getPublishedListings(supabase),
    getPublishedListingCovers(supabase),
  ])

  // Built once; includes covers for sold-out listings.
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
