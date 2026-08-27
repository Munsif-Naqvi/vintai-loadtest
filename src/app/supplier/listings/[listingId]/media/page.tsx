import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getListingForEdit } from '@/features/listings/queries/get-listing-for-edit'
import { getListingMedia } from '@/features/listings/queries/get-listing-media'
import { UploadListingMediaForm } from '@/features/listings/components/upload-listing-media-form'
import { ListingMediaItem } from '@/features/listings/components/listing-media-item'
import { EmptyState } from '@/components/ui/empty-state'

const STORAGE_BUCKET = 'listing-media'

interface ListingMediaPageProps {
  params: Promise<{ listingId: string }>
}

function ImageIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="16" height="14" rx="2" />
      <circle cx="7.5" cy="9" r="1.3" />
      <path d="M19 14l-5-5-8 8" />
    </svg>
  )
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

      <UploadListingMediaForm listingId={listingId} currentCount={media.length} />

      {media.length === 0 ? (
        <EmptyState
          icon={<ImageIcon />}
          title="No images yet"
          description="Upload an image above, then choose one as the cover shown on the marketplace."
        />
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
    </div>
  )
}
