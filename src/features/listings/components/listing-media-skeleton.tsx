import { Skeleton } from "@/components/ui/skeleton"

// Shaped to match the media page's real layout (an upload row, then a
// grid of image cards).
export function ListingMediaSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-16 w-full" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="aspect-square w-full rounded-lg" />
        ))}
      </div>
    </div>
  )
}
