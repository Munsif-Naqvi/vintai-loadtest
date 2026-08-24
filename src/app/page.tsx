import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getPublishedListings } from '@/features/listings/queries/get-published-listings'
import { getPublishedListingCovers } from '@/features/listings/queries/get-published-listing-covers'
import { formatPrice } from '@/lib/currency'

const STORAGE_BUCKET = 'listing-media'

// Public route: not under /supplier/* or /reseller/*, so the Proxy's
// authentication boundary does not apply here, and this page does not
// depend on the current user or session in any way.
export default async function MarketplacePage() {
  const supabase = await createClient()

  const [listings, covers] = await Promise.all([
    getPublishedListings(supabase),
    getPublishedListingCovers(supabase),
  ])

  // listing_id -> public cover URL. Built once here; the card below just
  // does a lookup, no per-card query.
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data
        .publicUrl,
    ])
  )

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Listings</h1>
        <p className="text-sm text-muted-foreground">
          Browse available inventory. No account required.
        </p>
      </div>

      {listings.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No listings are available right now.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {listings.map((listing) => {
            const coverUrl = coverUrlByListingId.get(listing.id) ?? null

            return (
              <Link
                key={listing.id}
                href={`/listings/${listing.id}`}
                className="flex flex-col gap-2 rounded-md border border-input p-4 hover:border-foreground"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-md bg-muted">
                  {listing.status === 'OutOfStock' && (
                    <span className="absolute right-2 top-2 z-10 rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background">
                      Out of Stock
                    </span>
                  )}
                  {coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={coverUrl}
                      alt={listing.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                      No image
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <h2 className="font-medium">{listing.title}</h2>

                  {listing.description && (
                    <p className="text-sm text-muted-foreground">
                      {listing.description}
                    </p>
                  )}

                  <p className="text-sm text-muted-foreground">
                    {listing.brand} · {listing.category} · Grade{' '}
                    {listing.declared_grade}
                  </p>

                  <p className="text-sm text-muted-foreground">
                    {formatPrice(listing.price)} / bale · {listing.pieces_per_bale}{' '}
                    pieces per bale
                  </p>

                  <p className="text-sm text-muted-foreground">
                    {listing.available_quantity} bales available
                  </p>

                  <p className="text-xs text-muted-foreground">
                    Listed {new Date(listing.created_at).toLocaleDateString()}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </main>
  )
}