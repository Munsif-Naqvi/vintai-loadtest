import { Skeleton } from "@/components/ui/skeleton"

// Mirrors the shape LiveDiscoverySections renders once loaded (a
// section label + a grid of thumbnail cards), so the loading state
// doesn't jump/reflow when real content arrives.
export function LiveDiscoverySkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="aspect-video w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  )
}
