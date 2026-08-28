import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getListingForEdit } from '@/features/listings/queries/get-listing-for-edit'
import { getListingMedia } from '@/features/listings/queries/get-listing-media'
import { ListingMediaManager } from '@/features/listings/components/listing-media-manager'

const STORAGE_BUCKET = 'listing-media'

interface ListingMediaPageProps {
  params: Promise<{ listingId: string }>
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders. Ownership of the
// specific listing is verified via getListingForEdit()'s query itself
// (id + supplier_id), the same ownership mechanism the media Server
// Actions use — not a second authorization system.
//
// Restyled for Stage 5 (supplier listings UI migration). Rendered inside
// AppShell, which already provides the page's outer <main>/max-width/
// padding — this page returns a plain container rather than a second
// nested <main>. getListingForEdit/getListingMedia and the storage
// path/public-URL resolution below are unchanged (per docs/listings.md:
// storage paths and media RLS are not a UI-migration concern).
export default async function ListingMediaPage({ params }: ListingMediaPageProps) {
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
          This listing does not exist, or you do not have permission to manage it.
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
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link
        href={`/supplier/listings/${listingId}/edit`}
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← Back to Edit Listing
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Manage Images</h1>
        <p className="text-muted-foreground text-sm">{listing.title}</p>
      </div>

      <ListingMediaManager listingId={listingId} media={mediaWithUrls} />
    </div>
  )
}
