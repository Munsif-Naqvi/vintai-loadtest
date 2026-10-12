import { Skeleton } from "@/components/ui/skeleton"

// Matches the watch page layout so nothing reflows on load.
export function LiveViewerSkeleton() {
  return (
    <div className="grid gap-3.5 lg:grid-cols-[1fr_336px]">
      <Skeleton className="aspect-[3/2] w-full rounded-xl" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    </div>
  )
}
