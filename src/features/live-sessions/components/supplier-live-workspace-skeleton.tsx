import { Skeleton } from "@/components/ui/skeleton"

// Mirrors SupplierLiveWorkspace's own shape (see that component) so
// nothing jumps/reflows once real data and the broadcaster connection
// arrive: the countdown/end-session row, then a video column + sidebar
// grid that stays single-column on mobile and only splits at `lg`,
// exactly matching SupplierLiveWorkspace's own `lg:grid-cols-[1fr_340px]`
// and BrowserBroadcaster's own `aspect-[3/4] ... lg:aspect-video` video
// treatment — this is deliberately mobile-first, same as the real
// workspace it stands in for.
export function SupplierLiveWorkspaceSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="size-8 rounded-md" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="flex flex-col gap-2">
          <Skeleton className="aspect-[3/4] w-full rounded-xl lg:aspect-video" />
        </div>

        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      </div>
    </div>
  )
}
