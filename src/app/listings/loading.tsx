import { ListingGridSkeleton } from '@/features/listings/components/listing-grid-skeleton'

// Refinement 9 (2026-08-28): moved verbatim from the (marketplace) route
// group's own loading.tsx, along with the full-catalogue page itself
// (see /listings/page.tsx's own comment) — unchanged.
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
