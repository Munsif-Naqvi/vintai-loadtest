import { Skeleton } from '@/components/ui/skeleton'
import { LiveViewerSkeleton } from '@/features/live-sessions/components/live-viewer-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-4 w-24" />
      </div>
      <LiveViewerSkeleton />
    </div>
  )
}
