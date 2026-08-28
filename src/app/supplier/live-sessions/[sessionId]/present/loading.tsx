import { Skeleton } from '@/components/ui/skeleton'
import { SupplierLiveWorkspaceSkeleton } from '@/features/live-sessions/components/supplier-live-workspace-skeleton'

// Mirrors the loaded page's own header (back-link + h1, "flex flex-col
// gap-1" inside the page's outer "flex flex-col gap-3" — see
// present/page.tsx) before handing off to SupplierLiveWorkspaceSkeleton
// for the workspace body. Same pattern as
// live/[sessionId]/watch/loading.tsx.
export default function Loading() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-6 w-56" />
      </div>
      <SupplierLiveWorkspaceSkeleton />
    </div>
  )
}
