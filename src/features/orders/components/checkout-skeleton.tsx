import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Shared loading.tsx skeleton for both checkout routes.
export function CheckoutSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-24" />
      <Card className="gap-2 py-4">
        <div className="flex flex-col gap-2 px-5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
        </div>
      </Card>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-32" />
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-full" />
          </div>
        ))}
        <Skeleton className="mt-1 h-8 w-full" />
      </div>
    </div>
  )
}
