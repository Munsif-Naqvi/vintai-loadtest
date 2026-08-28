import { UploadListingMediaForm } from './upload-listing-media-form'
import { ListingMediaItem } from './listing-media-item'
import { EmptyState } from '@/components/ui/empty-state'
import type { ListingMedia } from '../types'

interface ListingMediaManagerProps {
  listingId: string
  media: { item: ListingMedia; publicUrl: string }[]
  // Refinement 6 (2026-08-28): optional — see UploadListingMediaForm and
  // ListingMediaItem's own comments for why. Threaded straight through to
  // both; this component still owns no state and no Supabase reference
  // of its own.
  onMutated?: () => void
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

// Refinement 4 (2026-08-28): extracted from what was then the standalone
// /supplier/listings/[listingId]/media page, so the exact same upload
// form + preview grid + cover/delete controls could also render inline
// on the Edit Listing page — one implementation, not a second
// media-management flow. UploadListingMediaForm and ListingMediaItem
// (and the uploadListingMedia/setCoverListingMedia/deleteListingMedia
// Server Actions they call) are reused completely unmodified; this
// component only arranges them.
//
// Refinement 5 (2026-08-28): that standalone /media route has since
// been removed entirely (it was fully redundant once this rendered
// inline on Edit) — this component is now the ONLY place a supplier
// manages a listing's images, reached exclusively via the Edit Listing
// page. Callers do their own getListingMedia fetch + getPublicUrl
// resolution first and pass the result in as plain props — this stays a
// presentational component with no Supabase reference of its own,
// matching this feature's other list/grid components (e.g. ListingGrid).
//
// Refinement 6 (2026-08-28): also now used inline on the New Listing
// page, once the listing itself has been created (see CreateListingForm)
// — same component, same actions, no second implementation. That caller
// is a Server-Component-free client flow with no route-level
// revalidatePath to lean on, so it passes onMutated to refetch its own
// local media state after each successful upload/cover/delete; Edit
// still passes nothing and is completely unaffected.
export function ListingMediaManager({ listingId, media, onMutated }: ListingMediaManagerProps) {
  return (
    <div className="flex flex-col gap-4">
      <UploadListingMediaForm
        listingId={listingId}
        currentCount={media.length}
        onUploaded={onMutated}
      />

      {media.length === 0 ? (
        <EmptyState
          icon={<ImageIcon />}
          title="No images yet"
          description="Add an image above — the first one becomes the cover shown on the marketplace."
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {media.map(({ item, publicUrl }) => (
            <ListingMediaItem
              key={item.id}
              media={item}
              listingId={listingId}
              publicUrl={publicUrl}
              onMutated={onMutated}
            />
          ))}
        </div>
      )}
    </div>
  )
}
