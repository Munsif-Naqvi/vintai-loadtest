import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Shaped to match ResellerOrderList's real row layout, so the loading
// state doesn't visually jump/reflow once real data arrives. Pure
// presentation — no data, no domain knowledge beyond "an order row has
// roughly this shape."
export function ResellerOrderListSkeleton() {
  return (
    <Card className="divide-border divide-y overflow-hidden py-0">
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex items-center gap-3.5 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-32" />
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
        </div>
      ))}
    </Card>
  )
}