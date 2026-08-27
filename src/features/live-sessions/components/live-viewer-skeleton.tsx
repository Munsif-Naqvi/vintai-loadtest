import { Skeleton } from "@/components/ui/skeleton"

// Mirrors the shape of the loaded watch page (video column + sidebar
// panel), so nothing jumps/reflows once real data and the WebRtcPlayer
// connection arrive.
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
