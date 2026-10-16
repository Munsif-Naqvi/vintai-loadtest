import { cn } from "@/utils/utils"
import { Skeleton } from "@/components/ui/skeleton"

interface ListingGridSkeletonProps {
  // Mirrors ListingGrid's mobileCarouselLimit: one scrolling row of this
  // many cards below `sm`, the normal grid from `sm` up.
  mobileCarouselLimit?: number
}

export function ListingGridSkeleton({ mobileCarouselLimit }: ListingGridSkeletonProps = {}) {
  const carousel = mobileCarouselLimit !== undefined

  return (
    <div
      className={cn(
        carousel
          ? "flex gap-3 overflow-hidden sm:grid sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
          : "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 content:gap-x-5 content:gap-y-8"
      )}
    >
      {Array.from({ length: 8 }).map((_, index) => (
        <div
          key={index}
          className={cn(
            "flex flex-col gap-2",
            carousel && "w-[44%] shrink-0 sm:w-auto",
            carousel && index >= mobileCarouselLimit && "hidden sm:flex"
          )}
        >
          <Skeleton className="aspect-[4/5] w-full rounded-2xl" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-5 w-1/3" />
        </div>
      ))}
    </div>
  )
}
