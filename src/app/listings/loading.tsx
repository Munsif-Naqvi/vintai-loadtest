import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-xl font-bold">Listings</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Every published item across VintAI's suppliers.
      </p>
      <ListingGridSkeleton />
    </div>
  )
}
