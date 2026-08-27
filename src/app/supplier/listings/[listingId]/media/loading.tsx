import { ListingMediaSkeleton } from '@/features/listings/components/listing-media-skeleton'

export default function Loading() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <ListingMediaSkeleton />
    </div>
  )
}
