import type { ReactNode } from "react"
import Link from "next/link"
import { cn } from "@/utils/utils"
import { buttonVariants } from "@/components/ui/button"
import { ListingGrid } from "./listing-grid"
import type { ListingRating } from "@/features/reviews/types"
import type { ListingCardData } from "../types"

// Black "View All" button: full width on phones, centred from sm up.
export function ViewAllLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant: "ink", size: "lg" }), "w-full sm:w-auto sm:self-center")}>
      {children}
    </Link>
  )
}

interface ListingRailProps {
  // Id of the heading, which labels the section.
  id: string
  title: ReactNode
  description?: ReactNode
  listings: ListingCardData[]
  coverUrlByListingId: Map<string, string>
  // Listings presented in a live session right now ("Live now" flag).
  liveListingIds?: ReadonlySet<string>
  // Card ratings (★ 4.8 (12)) by listing id; listings without reviews
  // are absent and show no rating.
  ratingByListingId?: ReadonlyMap<string, ListingRating>
  // Phones show at most this many, as one scrollable row.
  mobileLimit: number
  // Names the phone carousel for assistive tech.
  carouselLabel: string
  desktopColumns?: 3 | 4
  viewAll: { href: string; label: string }
  className?: string
}

// A titled row of listing cards with a View All link: the homepage's
// sections, the Live page's listings and the listing page's "More from
// this supplier" / "Similar items". A scrollable row on phones, the
// catalogue grid from sm up. Callers hide the rail when it has nothing
// to show; it never renders an empty state itself.
export function ListingRail({
  id,
  title,
  description,
  listings,
  coverUrlByListingId,
  liveListingIds,
  ratingByListingId,
  mobileLimit,
  carouselLabel,
  desktopColumns,
  viewAll,
  className,
}: ListingRailProps) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-5", className)}>
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-2xl font-bold content:text-3xl">
          {title}
        </h2>
        {description && <p className="text-muted-foreground text-sm content:text-[15px]">{description}</p>}
      </div>
      <ListingGrid
        listings={listings}
        coverUrlByListingId={coverUrlByListingId}
        mobileCarouselLimit={mobileLimit}
        carouselLabel={carouselLabel}
        liveListingIds={liveListingIds}
        ratingByListingId={ratingByListingId}
        desktopColumns={desktopColumns}
      />
      <ViewAllLink href={viewAll.href}>{viewAll.label}</ViewAllLink>
    </section>
  )
}
