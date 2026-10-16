import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getListingForEdit } from '@/features/listings/queries/get-listing-for-edit'
import { getListingMedia } from '@/features/listings/queries/get-listing-media'
import { EditListingForm } from '@/features/listings/components/edit-listing-form'
import { ListingStatusBadge } from '@/features/listings/components/listing-status-badge'
import { ListingMediaManager } from '@/features/listings/components/listing-media-manager'
import { Card, CardContent } from '@/components/ui/card'

const STORAGE_BUCKET = 'listing-media'

interface EditListingPageProps {
  params: Promise<{ listingId: string }>
}

// The proxy handles auth; getListingForEdit's query (id + supplier_id)
// enforces ownership of the listing.
export default async function EditListingPage({ params }: EditListingPageProps) {
  const { listingId } = await params

  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const listing = await getListingForEdit(supabase, listingId, profile.id)

  if (!listing) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground text-sm">
          This listing does not exist, or you do not have permission to edit it.
        </p>
        <Link
          href="/supplier/listings"
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        >
          ← Back to My Listings
        </Link>
      </div>
    )
  }

  const media = await getListingMedia(supabase, listingId)
  const mediaWithUrls = media.map((item) => ({
    item,
    publicUrl: supabase.storage.from(STORAGE_BUCKET).getPublicUrl(item.storage_path).data.publicUrl,
  }))

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <Link
        href="/supplier/listings"
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← Back to Listings
      </Link>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-3xl font-extrabold content:text-4xl">Edit listing</h1>
          <ListingStatusBadge status={listing.status} />
        </div>
        <p className="text-muted-foreground text-sm">{listing.title}</p>
      </div>

      <EditListingForm listing={listing} />

      <Card className="py-5">
        <CardContent className="flex flex-col gap-3">
          {/* "Replace" = add then delete, using the existing controls. */}
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold">Photos</h2>
            <p className="text-muted-foreground text-xs">
              Add up to 3 images.
            </p>
          </div>
          <ListingMediaManager listingId={listingId} media={mediaWithUrls} />
        </CardContent>
      </Card>
    </div>
  )
}
