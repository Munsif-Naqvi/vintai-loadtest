import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { formatPrice } from '@/lib/currency'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getListingMedia } from '@/features/listings/queries/get-listing-media'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { BuyNowForm } from '@/features/orders/components/buy-now-form'

const STORAGE_BUCKET = 'listing-media'

interface ListingDetailPageProps {
  params: Promise<{ id: string }>
}

// Public route: not under /supplier/* or /reseller/*, so the Proxy's
// authentication boundary does not apply here. The listing content
// itself still renders identically regardless of who's visiting — the
// viewer identity fetched below (2026-08-21) exists only to decide what
// Buy Now shows, not to gate access to the listing page itself.
export default async function ListingDetailPage({ params }: ListingDetailPageProps) {
  const { id } = await params

  const supabase = await createClient()
  const listing = await getPublishedListingById(supabase, id)

  // Not gating page access on this — an unauthenticated visitor or a
  // supplier can still fully view the listing, exactly as before. This
  // is purely so BuyNowForm can decide what happens when Buy Now is
  // clicked, without showing a purchase form to someone who isn't
  // eligible to use it.
  const viewerProfile = await getCurrentUserProfile()

  // A missing, Draft, or Archived listing resolves to null here and the
  // same generic not-found page — nothing distinguishes "doesn't exist"
  // from "exists but isn't public." OutOfStock listings DO resolve
  // successfully (product decision, 2026-08-19: a sold-out listing stays
  // visible with a status indicator, rather than disappearing).
  if (!listing) {
    notFound()
  }

  // The listing is already confirmed public at this point, so fetching
  // its media by listing_id (no ownership check) is appropriate here —
  // reuses the same query the supplier media surface uses.
  const media = await getListingMedia(supabase, id)

  const mediaWithUrls = media.map((item) => ({
    ...item,
    publicUrl: supabase.storage.from(STORAGE_BUCKET).getPublicUrl(item.storage_path)
      .data.publicUrl,
  }))

  const cover = mediaWithUrls.find((item) => item.is_cover) ?? mediaWithUrls[0] ?? null
  const secondaryImages = mediaWithUrls.filter((item) => item.id !== cover?.id)

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-12">
      <Link
        href="/"
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        ← Back to marketplace
      </Link>

      <div className="flex flex-col gap-4">
        <div className="aspect-video w-full overflow-hidden rounded-md bg-muted">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cover.publicUrl}
              alt={listing.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-sm text-muted-foreground">
              No image available
            </div>
          )}
        </div>

        {secondaryImages.length > 0 && (
          <div className="flex gap-3">
            {secondaryImages.map((item) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={item.id}
                src={item.publicUrl}
                alt={listing.title}
                className="h-20 w-20 rounded-md object-cover"
              />
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold">{listing.title}</h1>
          {listing.status === 'OutOfStock' && (
            <span className="rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background">
              Out of Stock
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {listing.brand} · {listing.category} · Grade {listing.declared_grade}
        </p>
        {listing.description && (
          <p className="text-sm text-muted-foreground">{listing.description}</p>
        )}
      </div>

      <div className="flex flex-col gap-1 rounded-md border border-input p-4">
        <p className="text-lg font-medium">
          {formatPrice(listing.price)}{' '}
          <span className="text-sm font-normal text-muted-foreground">per bale</span>
        </p>
        <p className="text-sm text-muted-foreground">
          {listing.pieces_per_bale} pieces per bale
        </p>
        <p className="text-sm text-muted-foreground">
          {listing.available_quantity} bales available
        </p>
      </div>

      <BuyNowForm
        listingId={listing.id}
        availableQuantity={listing.available_quantity}
        viewerRole={viewerProfile?.role ?? null}
      />
    </main>
  )
}