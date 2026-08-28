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

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders. Ownership of the
// specific listing is enforced by getListingForEdit()'s query itself
// (id + supplier_id), not by trusting the route param.
//
// Restyled for Stage 5 (supplier listings UI migration), using the
// approved wireframe's listing-edit screen as visual reference. Rendered
// inside AppShell, which already provides the page's outer <main>/
// max-width/padding — this page returns a plain narrow container
// rather than a second nested <main>. getListingForEdit is unchanged.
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

  // Refinement 4 (2026-08-28): media is now managed inline on this page
  // (see ListingMediaManager below) instead of only via the separate
  // "Manage photos" link — same getListingMedia query and public-URL
  // resolution the standalone /media page already used, reused here
  // unmodified, not a new fetch pattern.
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
          <h1 className="text-xl font-bold">Edit listing</h1>
          <ListingStatusBadge status={listing.status} />
        </div>
        <p className="text-muted-foreground text-sm">{listing.title}</p>
      </div>

      <EditListingForm listing={listing} />

      <Card className="py-5">
        <CardContent className="flex flex-col gap-3">
          {/* Refinement 5 (2026-08-28): the copy below is meant to make
              this section legible on its own, without a separate
              standalone page's own heading/intro to lean on any more —
              same requirement ListingMediaManager's own count/Cover
              badge/Set-as-cover/Delete controls already satisfy for
              "which image is the cover" and "how to add, remove, or
              change the cover"; "replace" is add-then-delete (or
              delete-then-add) using those same two existing controls,
              not a new third action. */}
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
