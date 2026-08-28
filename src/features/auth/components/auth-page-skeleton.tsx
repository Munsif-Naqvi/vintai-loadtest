import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Refinement 7 (2026-08-28): feeds Next.js's own loading.tsx route-segment
// convention for /sign-in and /sign-up — same pattern as
// ListingFormSkeleton, shaped to match those pages' real shell (centered
// logo/tagline, a Card containing a heading and a couple of fields, a
// footer link) so the loading state reads as a natural continuation of
// the real page rather than a generic spinner. Shared by both routes
// since their outer shape is identical; the two loading.tsx files each
// still own the exact same outer container class the real page uses.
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
