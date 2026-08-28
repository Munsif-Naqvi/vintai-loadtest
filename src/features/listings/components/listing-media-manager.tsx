import { UploadListingMediaForm } from './upload-listing-media-form'
import { ListingMediaItem } from './listing-media-item'
import { EmptyState } from '@/components/ui/empty-state'
import type { ListingMedia } from '../types'

interface ListingMediaManagerProps {
  listingId: string
  media: { item: ListingMedia; publicUrl: string }[]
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

// Refinement 4 (2026-08-28): extracted from the standalone
// /supplier/listings/[listingId]/media page so the exact same upload
// form + preview grid + cover/delete controls can also render inline on
// the Create/Edit listing experience — one implementation, two call
// sites, not a second media-management flow. UploadListingMediaForm and
// ListingMediaItem (and the uploadListingMedia/setCoverListingMedia/
// deleteListingMedia Server Actions they call) are reused completely
// unmodified; this component only arranges them, same as the page it
// was lifted from did. Callers do their own getListingMedia fetch +
// getPublicUrl resolution first (same as before) and pass the result in
// as plain props — this stays a presentational component with no
// Supabase reference of its own, matching this feature's other list/grid
// components (e.g. ListingGrid).
export function ListingMediaManager({ listingId, media }: ListingMediaManagerProps) {
  return (
    <div className="flex flex-col gap-4">
      <UploadListingMediaForm listingId={listingId} currentCount={media.length} />

      {media.length === 0 ? (
        <EmptyState
          icon={<ImageIcon />}
          title="No images yet"
          description="Upload an image above, then choose one as the cover shown on the marketplace."
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {media.map(({ item, publicUrl }) => (
            <ListingMediaItem key={item.id} media={item} listingId={listingId} publicUrl={publicUrl} />
          ))}
        </div>
      )}
    </div>
  )
}
