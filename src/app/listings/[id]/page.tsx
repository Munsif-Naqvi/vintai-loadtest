import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getListingMedia } from '@/features/listings/queries/get-listing-media'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { ListingDetail } from '@/features/listings/components/listing-detail'
import { getLiveSessionPresentingListing } from '@/features/live-sessions/queries/get-live-listings'

const STORAGE_BUCKET = 'listing-media'

interface ListingDetailPageProps {
  params: Promise<{ id: string }>
}

// Public route. The viewer's identity only decides what Buy Now shows.
export default async function ListingDetailPage({ params }: ListingDetailPageProps) {
  const { id } = await params

  const supabase = await createClient()
  const listing = await getPublishedListingById(supabase, id)

  const viewerProfile = await getCurrentUserProfile()

  // Missing, Draft and Archived all 404 the same way; OutOfStock resolves.
  if (!listing) {
    notFound()
  }

  const [media, liveSession] = await Promise.all([
    getListingMedia(supabase, id),
    getLiveSessionPresentingListing(supabase, id),
  ])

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
      liveSession={liveSession}
    />
  )
}