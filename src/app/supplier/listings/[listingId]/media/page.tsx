import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/queries/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getListingForEdit } from '@/features/listings/queries/get-listing-for-edit'
import { getListingMedia } from '@/features/listings/queries/get-listing-media'
import { UploadListingMediaForm } from '@/features/listings/components/upload-listing-media-form'
import { ListingMediaItem } from '@/features/listings/components/listing-media-item'

const STORAGE_BUCKET = 'listing-media'

interface ListingMediaPageProps {
  params: Promise<{ listingId: string }>
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders. Ownership of the
// specific listing is verified via getListingForEdit()'s query itself
// (id + supplier_id), the same ownership mechanism the media Server
// Actions use — not a second authorization system.
export default async function ListingMediaPage({ params }: ListingMediaPageProps) {
  const { listingId } = await params

  const profile = await getCurrentUserProfile()

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }

  const supabase = await createClient()
  const listing = await getListingForEdit(supabase, listingId, profile.id)

  if (!listing) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This listing does not exist, or you do not have permission to manage it.
        </p>
        <Link
          href="/supplier/listings"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to My Listings
        </Link>
      </main>
    )
  }

  const media = await getListingMedia(supabase, listingId)

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Manage Images</h1>
          <Link
            href="/supplier/listings"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Back to My Listings
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">{listing.title}</p>
      </div>

      <UploadListingMediaForm listingId={listingId} currentCount={media.length} />

      {media.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No images yet. Upload one above.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {media.map((item) => {
            const { data } = supabase.storage
              .from(STORAGE_BUCKET)
              .getPublicUrl(item.storage_path)

            return (
              <ListingMediaItem
                key={item.id}
                media={item}
                listingId={listingId}
                publicUrl={data.publicUrl}
              />
            )
          })}
        </div>
      )}
    </main>
  )
}