import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Shaped to match SupplierListingRow's real layout (thumbnail, title/
// meta, quantity, status badge, actions).
export function SupplierListingsSkeleton() {
  return (
    <Card className="gap-0 py-0">
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-4 border-b border-border px-5 py-3 last:border-b-0"
        >
          <Skeleton className="h-12 w-10 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </Card>
  )
}
