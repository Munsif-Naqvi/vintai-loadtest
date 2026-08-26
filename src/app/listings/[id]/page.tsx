import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getListingMedia } from '@/features/listings/queries/get-listing-media'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { ListingDetail } from '@/features/listings/components/listing-detail'

const STORAGE_BUCKET = 'listing-media'

interface ListingDetailPageProps {
  params: Promise<{ id: string }>
}

// Public route: not under /supplier/* or /reseller/*, so the Proxy's
// authentication boundary does not apply here. The listing content
// itself still renders identically regardless of who's visiting — the
// viewer identity fetched below exists only to decide what Buy Now
// shows, not to gate access to the listing page itself. Completely
// unchanged reasoning from before this migration.
//
// Kept thin — getPublishedListingById/getListingMedia are completely
// unchanged, same public-column selection, same RLS backstop.
export default async function ListingDetailPage({ params }: ListingDetailPageProps) {
  const { id } = await params

  const supabase = await createClient()
  const listing = await getPublishedListingById(supabase, id)

  const viewerProfile = await getCurrentUserProfile()

  // A missing, Draft, or Archived listing resolves to null here and the
  // same generic not-found page — nothing distinguishes "doesn't exist"
  // from "exists but isn't public." OutOfStock listings DO resolve
  // successfully, unchanged from before this migration.
  if (!listing) {
    notFound()
  }

  const media = await getListingMedia(supabase, id)

  const mediaWithUrls = media.map((item) => ({
    id: item.id,
    isCover: item.is_cover,
    publicUrl: supabase.storage.from(STORAGE_BUCKET).getPublicUrl(item.storage_path).data
      .publicUrl,
  }))

  const cover = mediaWithUrls.find((item) => item.isCover) ?? mediaWithUrls[0] ?? null
  const secondaryImages = mediaWithUrls.filter((item) => item.id !== cover?.id)

  return (
    <ListingDetail
      listing={listing}
      cover={cover}
      secondaryImages={secondaryImages}
      viewerRole={viewerProfile?.role ?? null}
    />
  )
}