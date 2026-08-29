import { Skeleton } from '@/components/ui/skeleton'
import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'

// Refinement 9 (2026-08-28): reshaped for the homepage's own two-section
// preview layout (Live & Upcoming, then Listings) instead of the single
// full-catalogue grid this file used to skeleton — that skeleton moved,
// unchanged, to /listings/loading.tsx. ListingGridSkeleton itself is
// reused completely unmodified.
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
        <ListingGridSkeleton />
      </div>
    </div>
  )
}
