import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getPublicSupplierById } from '@/features/suppliers/queries/search-suppliers'
import { fetchSupplierSessionStatuses } from '@/features/live-sessions/queries/get-supplier-session-statuses'
import { getLiveSessionsWithPresenting } from '@/features/live-sessions/queries/get-live-sessions-with-presenting'
import { getLiveListingIdsForSessions } from '@/features/live-sessions/queries/get-live-listings'
import { searchListings } from '@/features/listings/queries/search-listings'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { buildSearchHref } from '@/features/listings/validation/search-listings'
import { getSupplierReviews } from '@/features/reviews/queries/get-reviews'
import { ReviewsSection } from '@/features/reviews/components/reviews-section'
import {
  SupplierProfile,
  type SupplierProfileListings,
  type SupplierProfileSessions,
} from '@/features/suppliers/components/supplier-profile'

const STORAGE_BUCKET = 'listing-media'
const SUPPLIER_PROFILE_LISTINGS_LIMIT = 12

interface SupplierProfilePageProps {
  params: Promise<{ id: string }>
}

// Public supplier profile. Unknown ids, malformed ids and suppliers not in
// the public directory (not Verified, or not an active account) all 404
// the same way. A failed lookup is an error (error.tsx), never a 404.
export default async function SupplierProfilePage({ params }: SupplierProfilePageProps) {
  const { id } = await params
  const supabase = await createClient()

  const result = await getPublicSupplierById(supabase, id)
  if (!result.ok) {
    throw new Error('Supplier profile could not be loaded.')
  }
  if (!result.supplier) {
    notFound()
  }
  const supplier = result.supplier

  // Listings: the same public search /listings uses, filtered to this
  // supplier, newest first, so View All continues the same list.
  // Reviews: direct supplier ratings only (never the listing ratings).
  const [sessionStatuses, listingResult, reviews] = await Promise.all([
    fetchSupplierSessionStatuses(supabase, { supplierId: supplier.id }),
    searchListings(supabase, {
      query: null,
      category: null,
      supplierId: supplier.id,
      brand: null,
      grade: null,
      minPrice: null,
      maxPrice: null,
      inStockOnly: false,
      sort: 'newest',
      limit: SUPPLIER_PROFILE_LISTINGS_LIMIT,
      offset: 0,
      scope: 'direct',
    }),
    getSupplierReviews(supabase, supplier.id),
  ])

  const status = sessionStatuses.ok ? sessionStatuses.bySupplierId.get(supplier.id) ?? { live: null, upcoming: null } : null

  const [liveWithPresenting, liveListingIds, covers] = await Promise.all([
    status?.live ? getLiveSessionsWithPresenting(supabase, [status.live]) : Promise.resolve([]),
    status?.live ? getLiveListingIdsForSessions(supabase, [status.live]) : Promise.resolve(new Set<string>()),
    listingResult.ok
      ? getListingCoversByIds(supabase, listingResult.data.items.map((listing) => listing.id))
      : Promise.resolve([]),
  ])

  const sessions: SupplierProfileSessions = status
    ? { ok: true, live: liveWithPresenting[0] ?? null, upcoming: status.upcoming }
    : { ok: false }
  const listings: SupplierProfileListings = listingResult.ok
    ? { ok: true, items: listingResult.data.items, total: listingResult.data.total }
    : { ok: false }

  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <SupplierProfile
      supplier={supplier}
      sessions={sessions}
      listings={listings}
      coverUrlByListingId={coverUrlByListingId}
      viewAllHref={buildSearchHref({ supplierId: supplier.id, sort: 'newest' })}
      liveListingIds={liveListingIds}
      reviews={<ReviewsSection id="supplier-reviews" title="Supplier Reviews" subject="supplier" result={reviews} />}
      rating={
        reviews.ok && reviews.summary && reviews.summary.ratingCount > 0 && reviews.summary.ratingAverage !== null
          ? { average: reviews.summary.ratingAverage, count: reviews.summary.ratingCount }
          : null
      }
    />
  )
}
