import Link from "next/link"
import { EmptyState } from "@/components/ui/empty-state"
import { buttonVariants } from "@/components/ui/button"
import { ListingGrid } from "./listing-grid"
import { AlertIcon, ResultsPagination, SearchIcon } from "./search-results"
import { buildSimilarHref } from "../validation/similar-listings"
import type { SimilarPageView } from "../queries/get-similar-page-data"
import type { ListingRating } from "@/features/reviews/types"

interface SimilarResultsProps {
  view: SimilarPageView
  // The id from the URL (null when malformed), for retry and paging links.
  listingId: string | null
  page: number
  coverUrlByListingId: Map<string, string>
  liveListingIds?: ReadonlySet<string>
  // Card ratings (★ 4.8 (12)) by listing id; listings without reviews
  // are absent and show no rating.
  ratingByListingId?: ReadonlyMap<string, ListingRating>
}

const browseAllAction = (
  <Link href="/listings" className={buttonVariants({ variant: "outline" })}>
    Browse all listings
  </Link>
)

// Renders one SimilarPageView (/listings?similar_to=<id>). As with
// search, a failure never reads as "nothing similar", and an unknown
// reference never turns into plain browsing.
export function SimilarResults({ view, listingId, page, coverUrlByListingId, liveListingIds, ratingByListingId }: SimilarResultsProps) {
  switch (view.kind) {
    case "unavailable_reference":
      return (
        <EmptyState
          icon={<SearchIcon />}
          title="This listing isn't available"
          description="We couldn't find the listing these similar items were based on. It may have been removed or is no longer on sale."
          action={browseAllAction}
        />
      )

    case "error":
      return (
        <EmptyState
          role="alert"
          icon={<AlertIcon />}
          title="Similar items aren't available right now"
          description="Something went wrong on our side. Please try again in a moment."
          action={
            listingId ? (
              <Link href={buildSimilarHref(listingId, page)} className={buttonVariants()}>
                Try again
              </Link>
            ) : undefined
          }
        />
      )

    case "no_results":
      return (
        <EmptyState
          icon={<SearchIcon />}
          title="No similar items yet"
          description="Nothing on VintAI is close enough to this listing right now. New stock is added all the time."
          action={browseAllAction}
        />
      )

    case "past_end":
      return (
        <EmptyState
          icon={<SearchIcon />}
          title="This page is past the end of the results"
          description={`There are ${view.total} similar listings across ${view.lastPage} ${view.lastPage === 1 ? "page" : "pages"}.`}
          action={
            <Link href={buildSimilarHref(view.reference.id, view.lastPage)} className={buttonVariants({ variant: "outline" })}>
              Go to the last page
            </Link>
          }
        />
      )

    case "results": {
      const { items, total, offset, limit } = view.page
      const referenceId = view.reference.id
      return (
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm" aria-live="polite">
            <span className="text-foreground font-semibold">
              {total === 1 ? "1 similar listing" : `${total} similar listings`}
            </span>
            {total > items.length ? ` · showing ${offset + 1}–${offset + items.length}` : ""}
            {" · most similar first"}
          </p>
          <ListingGrid listings={items} coverUrlByListingId={coverUrlByListingId} liveListingIds={liveListingIds} ratingByListingId={ratingByListingId} />
          <ResultsPagination
            page={page}
            total={total}
            limit={limit}
            hrefForPage={(target) => buildSimilarHref(referenceId, target)}
          />
        </div>
      )
    }
  }
}
