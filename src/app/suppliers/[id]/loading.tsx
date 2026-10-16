import { Skeleton } from '@/components/ui/skeleton'
import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <Skeleton className="size-16 rounded-full" />
        <Skeleton className="h-6 w-48" />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="aspect-video w-full max-w-md rounded-xl" />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-24" />
        <ListingGridSkeleton />
      </div>
    </div>
  )
}
