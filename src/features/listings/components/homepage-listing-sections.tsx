import Link from "next/link"
import { ListingRail, ViewAllLink } from "./listing-rail"
import type { ListingRating } from "@/features/reviews/types"
import {
  HOMEPAGE_MOBILE_LIMIT,
  NEW_ARRIVALS_HREF,
  NEW_ARRIVALS_TITLE,
  type HomepageListingSection,
  type HomepageListingSections as Sections,
} from "../queries/get-homepage-listing-sections"

interface HomepageListingSectionsProps {
  sections: Sections
  coverUrlByListingId: Map<string, string>
  // Listings presented in a live session right now ("Live now" flag).
  liveListingIds?: ReadonlySet<string>
  // Card ratings (★ 4.8 (12)) by listing id; listings without reviews
  // are absent and show no rating.
  ratingByListingId?: ReadonlyMap<string, ListingRating>
}

function ListingSection({
  id,
  section,
  description,
  coverUrlByListingId,
  liveListingIds,
  ratingByListingId,
}: {
  id: string
  section: HomepageListingSection
  description?: string
  coverUrlByListingId: Map<string, string>
  liveListingIds?: ReadonlySet<string>
  ratingByListingId?: ReadonlyMap<string, ListingRating>
}) {
  return (
    <ListingRail
      id={id}
      title={section.title}
      description={description}
      listings={section.listings}
      coverUrlByListingId={coverUrlByListingId}
      liveListingIds={liveListingIds}
      ratingByListingId={ratingByListingId}
      mobileLimit={HOMEPAGE_MOBILE_LIMIT}
      carouselLabel={section.title}
      viewAll={{ href: section.viewAllHref, label: `View All ${section.title}` }}
    />
  )
}

// The homepage's listing discovery: New Arrivals, then one section per
// category that has public listings (in LISTING_CATEGORIES order). A
// failed query is reported as such, never rendered as an empty section.
export function HomepageListingSections({ sections, coverUrlByListingId, liveListingIds, ratingByListingId }: HomepageListingSectionsProps) {
  const { newArrivals, categories, failedCategories } = sections

  return (
    <div id="listings" className="flex min-w-0 flex-col gap-14 content:gap-16">
      {newArrivals ? (
        <ListingSection
          id="home-new-arrivals"
          section={newArrivals}
          description="The latest stock published across VintAI's suppliers."
          coverUrlByListingId={coverUrlByListingId}
          liveListingIds={liveListingIds}
          ratingByListingId={ratingByListingId}
        />
      ) : (
        <section aria-labelledby="home-new-arrivals" className="flex flex-col gap-3">
          <h2 id="home-new-arrivals" className="text-2xl font-bold content:text-3xl">
            {NEW_ARRIVALS_TITLE}
          </h2>
          <p role="alert" className="text-muted-foreground text-sm">
            New arrivals couldn&apos;t be loaded right now. Please try again shortly.
          </p>
          <ViewAllLink href={NEW_ARRIVALS_HREF}>View All {NEW_ARRIVALS_TITLE}</ViewAllLink>
        </section>
      )}

      {categories.map((section, index) => (
        <ListingSection
          key={section.title}
          id={`home-category-${index}`}
          section={section}
          coverUrlByListingId={coverUrlByListingId}
          liveListingIds={liveListingIds}
          ratingByListingId={ratingByListingId}
        />
      ))}

      {failedCategories.length > 0 && (
        <p role="alert" className="text-muted-foreground text-sm">
          Some categories couldn&apos;t be loaded right now ({failedCategories.join(", ")}).{" "}
          <Link href="/listings" className="text-foreground font-medium underline underline-offset-4">
            Browse all listings
          </Link>
        </p>
      )}
    </div>
  )
}
