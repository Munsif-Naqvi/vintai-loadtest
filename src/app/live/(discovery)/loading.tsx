import { LiveDiscoverySkeleton } from '@/features/live-sessions/components/live-discovery-skeleton'
import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Live Now</h1>
        <p className="text-muted-foreground text-sm">What can I watch and buy right now?</p>
      </div>
      <LiveDiscoverySkeleton />
      <ListingGridSkeleton />
    </div>
  )
}
