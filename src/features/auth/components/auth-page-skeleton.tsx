import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// loading.tsx skeleton shared by /sign-in and /sign-up, matching their layout.
export function AuthPageSkeleton() {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-3.5 w-56" />

      <Card className="mt-4 w-full gap-4 pb-6">
        <CardContent className="flex flex-col gap-4 pt-5">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-9 w-full" />
        </CardContent>
      </Card>

      <Skeleton className="h-3.5 w-40" />
    </div>
  )
}
