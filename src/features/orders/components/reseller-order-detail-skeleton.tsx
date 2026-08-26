import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Shaped to match ResellerOrderDetail's real section layout.
export function ResellerOrderDetailSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-32" />
      <Card className="gap-3 pb-5">
        <div className="flex flex-col gap-2 px-5 pt-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-5 w-64" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <div className="flex flex-col gap-2 px-5">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
        </div>
      </Card>
      <Card className="gap-2 py-5">
        <Skeleton className="h-4 w-24 px-5" />
        <div className="flex flex-col gap-2 px-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-48" />
        </div>
      </Card>
    </div>
  )
}