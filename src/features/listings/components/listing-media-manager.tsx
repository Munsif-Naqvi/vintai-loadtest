import { UploadListingMediaForm } from './upload-listing-media-form'
import { ListingMediaItem } from './listing-media-item'
import { EmptyState } from '@/components/ui/empty-state'
import type { ListingMedia } from '../types'

interface ListingMediaManagerProps {
  listingId: string
  media: { item: ListingMedia; publicUrl: string }[]
  // Passed through to the upload form and items.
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

// The only place a supplier manages listing images (Edit and New Listing
// pages). Presentational: callers fetch media and pass it in. New Listing
// passes onMutated to refetch its local media state after each change,
// since it has no route revalidation to rely on.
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
          description="Add an image above. The first one becomes the cover shown on the marketplace."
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
