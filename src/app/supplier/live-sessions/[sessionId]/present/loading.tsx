import { Skeleton } from '@/components/ui/skeleton'
import { SupplierLiveWorkspaceSkeleton } from '@/features/live-sessions/components/supplier-live-workspace-skeleton'

// Page header skeleton, then SupplierLiveWorkspaceSkeleton.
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
