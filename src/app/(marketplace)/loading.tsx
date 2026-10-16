import { Skeleton } from '@/components/ui/skeleton'
import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'
import { HOMEPAGE_MOBILE_LIMIT } from '@/features/listings/queries/get-homepage-listing-sections'

// Matches the homepage's live preview and its first listing section
// (carousel on phones, grid from `sm` up).
export default function Loading() {
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-4 w-72" />
        </div>
        <ListingGridSkeleton mobileCarouselLimit={HOMEPAGE_MOBILE_LIMIT} />
      </div>
    </div>
  )
}
