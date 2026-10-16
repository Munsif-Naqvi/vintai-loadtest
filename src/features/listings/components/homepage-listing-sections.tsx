import Link from "next/link"
import { cn } from "@/utils/utils"
import { buttonVariants } from "@/components/ui/button"
import { ListingGrid } from "./listing-grid"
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
}

// Compact, centred primary (green) button; the label names the section.
function ViewAllLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={cn(buttonVariants(), "self-center px-3.5 text-[0.8rem] font-semibold")}>
      View All {label}
    </Link>
  )
}

function ListingSection({
  id,
  section,
  description,
  coverUrlByListingId,
}: {
  id: string
  section: HomepageListingSection
  description?: string
  coverUrlByListingId: Map<string, string>
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div>
        <h2 id={id} className="text-xl font-bold">
          {section.title}
        </h2>
        {description && <p className="text-muted-foreground text-sm">{description}</p>}
      </div>
      <ListingGrid
        listings={section.listings}
        coverUrlByListingId={coverUrlByListingId}
        mobileCarouselLimit={HOMEPAGE_MOBILE_LIMIT}
        carouselLabel={section.title}
      />
      <ViewAllLink href={section.viewAllHref} label={section.title} />
    </section>
  )
}

// The homepage's listing discovery: New Arrivals, then one section per
// category that has public listings (in LISTING_CATEGORIES order). A
// failed query is reported as such, never rendered as an empty section.
export function HomepageListingSections({ sections, coverUrlByListingId }: HomepageListingSectionsProps) {
  const { newArrivals, categories, failedCategories } = sections

  return (
    <div id="listings" className="flex min-w-0 flex-col gap-10">
      {newArrivals ? (
        <ListingSection
          id="home-new-arrivals"
          section={newArrivals}
          description="The latest stock published across VintAI's suppliers."
          coverUrlByListingId={coverUrlByListingId}
        />
      ) : (
        <section aria-labelledby="home-new-arrivals" className="flex flex-col gap-3">
          <h2 id="home-new-arrivals" className="text-xl font-bold">
            {NEW_ARRIVALS_TITLE}
          </h2>
          <p role="alert" className="text-muted-foreground text-sm">
            New arrivals couldn&apos;t be loaded right now. Please try again shortly.
          </p>
          <ViewAllLink href={NEW_ARRIVALS_HREF} label={NEW_ARRIVALS_TITLE} />
        </section>
      )}

      {categories.map((section, index) => (
        <ListingSection
          key={section.title}
          id={`home-category-${index}`}
          section={section}
          coverUrlByListingId={coverUrlByListingId}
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
