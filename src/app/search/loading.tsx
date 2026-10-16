import { Skeleton } from '@/components/ui/skeleton'
import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-bold">Search listings</h1>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
      <ListingGridSkeleton />
    </div>
  )
}
