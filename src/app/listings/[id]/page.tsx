import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import {
  getCachedListingCoversByIds,
  getCachedListingMedia,
  getCachedMoreFromSupplier,
  getCachedPublishedListingWithSupplier,
  getCachedSimilarListings,
} from '@/features/listings/queries/cached'
import { LISTING_PAGE_SECTION_LIMIT } from '@/features/listings/validation/similar-listings'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { ListingDetail } from '@/features/listings/components/listing-detail'
import { RelatedListings } from '@/features/listings/components/related-listings'
import { getCachedLiveSessionsByListing } from '@/features/live-sessions/queries/cached'
import { getCachedPublicSupplierById } from '@/features/suppliers/queries/cached'
import { supplierProfileHref } from '@/features/suppliers/validation/supplier-directory'
import { getCachedListingReviews } from '@/features/reviews/queries/cached'
import { ReviewsSection } from '@/features/reviews/components/reviews-section'

const STORAGE_BUCKET = 'listing-media'

interface ListingDetailPageProps {
  params: Promise<{ id: string }>
}

// Public route. The viewer's identity only decides what Buy Now shows.
export default async function ListingDetailPage({ params }: ListingDetailPageProps) {
  const { id } = await params

  const supabase = await createClient()
  const [found, viewerProfile] = await Promise.all([
    getCachedPublishedListingWithSupplier(id),
    getCurrentUserProfile(),
  ])

  // Missing, Draft and Archived all 404 the same way; OutOfStock resolves.
  if (!found) {
    notFound()
  }
  const { listing, supplierId } = found

  // A fixed number of bounded queries, all in parallel. "More from this
  // supplier" and "Similar items" are extras: a failure just leaves the
  // section out. The supplier lookup decides whether "Sold by" links to
  // their profile: only when the profile is public (a Verified, active
  // supplier), so the link never leads to a 404; a failed lookup leaves
  // the plain name. Reviews are this listing's own (verified purchases);
  // a failure shows an error in that section only.
  const [media, liveSessionsByListing, moreFromSupplier, similar, publicSupplier, reviews] = await Promise.all([
    getCachedListingMedia(id),
    getCachedLiveSessionsByListing(),
    getCachedMoreFromSupplier({ supplierId, excludeListingId: listing.id, limit: LISTING_PAGE_SECTION_LIMIT }),
    getCachedSimilarListings(listing.id, { limit: LISTING_PAGE_SECTION_LIMIT }),
    getCachedPublicSupplierById(supplierId),
    getCachedListingReviews(listing.id),
  ])
  const supplierHref = publicSupplier.ok && publicSupplier.supplier ? supplierProfileHref(publicSupplier.supplier.id) : null

  const moreFromSupplierListings = moreFromSupplier.ok ? moreFromSupplier.listings : []
  const similarListings = similar.ok ? similar.data.items : []

  // One cover lookup for every card in both sections.
  const relatedIds = [...new Set([...moreFromSupplierListings, ...similarListings].map((item) => item.id))]
  const relatedCovers = await getCachedListingCoversByIds(relatedIds)
  const publicUrl = (path: string) => supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl
  const coverUrlByListingId = new Map(relatedCovers.map((cover) => [cover.listing_id, publicUrl(cover.storage_path)]))

  const mediaWithUrls = media.map((item) => ({
    id: item.id,
    isCover: item.is_cover,
    publicUrl: publicUrl(item.storage_path),
  }))

  const cover = mediaWithUrls.find((item) => item.isCover) ?? mediaWithUrls[0] ?? null
  const secondaryImages = mediaWithUrls.filter((item) => item.id !== cover?.id)

  return (
    <ListingDetail
      listing={listing}
      cover={cover}
      secondaryImages={secondaryImages}
      viewerRole={viewerProfile?.role ?? null}
      liveSession={liveSessionsByListing.get(listing.id) ?? null}
      supplierHref={supplierHref}
      related={
        <>
          <div className="mt-12 border-t border-border pt-10 content:mt-16">
            <ReviewsSection id="listing-reviews" title="Listing reviews" subject="listing" result={reviews} />
          </div>
          <RelatedListings
          listingId={listing.id}
          supplier={{ id: supplierId, displayName: listing.supplier_display_name }}
          moreFromSupplier={moreFromSupplierListings}
          similar={similarListings}
          coverUrlByListingId={coverUrlByListingId}
          liveListingIds={new Set(liveSessionsByListing.keys())}
          />
        </>
      }
    />
  )
}
