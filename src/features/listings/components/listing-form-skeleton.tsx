import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Shaped to match CreateListingForm/EditListingForm's real card layout
// (a title field, paired field-rows, a description, a submit row).
export function ListingFormSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-32" />
      <Card className="py-5">
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-8 w-full" />
          <div className="grid grid-cols-1 gap-3 content:grid-cols-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
          <div className="grid grid-cols-1 gap-3 content:grid-cols-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-8 w-32" />
        </CardContent>
      </Card>
    </div>
  )
}
