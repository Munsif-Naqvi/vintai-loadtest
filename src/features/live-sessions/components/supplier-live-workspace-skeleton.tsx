import { Skeleton } from "@/components/ui/skeleton"

// Matches SupplierLiveWorkspace's layout so nothing reflows on load.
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
