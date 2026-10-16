import { Skeleton } from '@/components/ui/skeleton'
import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Listings</h1>
        <p className="text-muted-foreground text-sm">Every published item across VintAI&apos;s suppliers.</p>
      </div>
      <Skeleton className="h-9 w-full" />
      <div className="flex gap-2">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-8 w-24 shrink-0 rounded-full" />
        ))}
      </div>
      <ListingGridSkeleton />
    </div>
  )
}
