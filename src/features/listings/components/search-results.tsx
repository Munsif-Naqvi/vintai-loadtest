import Link from "next/link"
import { EmptyState } from "@/components/ui/empty-state"
import { buttonVariants } from "@/components/ui/button"
import { ListingGrid } from "./listing-grid"
import { buildSearchHref, type ListingSearchUrlState } from "../validation/search-listings"
import type { SearchPageView } from "../queries/get-search-page-data"
import { describeAlternatives } from "./search-alternatives-copy"
import type { ListingRating } from "@/features/reviews/types"

interface SearchResultsProps {
  view: SearchPageView
  state: ListingSearchUrlState
  page: number
  coverUrlByListingId: Map<string, string>
  liveListingIds?: ReadonlySet<string>
  // Card ratings (★ 4.8 (12)) by listing id; listings without reviews
  // are absent and show no rating.
  ratingByListingId?: ReadonlyMap<string, ListingRating>
}

export function SearchIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <circle cx="10" cy="10" r="6" />
      <path d="M14.5 14.5L19 19" />
    </svg>
  )
}

export function AlertIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 3l9 16H2L11 3z" />
      <path d="M11 9v4" />
      <path d="M11 16.5h.01" />
    </svg>
  )
}

function quoted(query: string | null) {
  return query ? `“${query}”` : ""
}

function clearFiltersHref(state: ListingSearchUrlState) {
  return buildSearchHref({ query: state.query, sort: state.sort })
}

// Previous / Next for any paginated results; `hrefForPage` keeps the
// rest of the URL state.
export function ResultsPagination({
  page,
  total,
  limit,
  hrefForPage,
}: {
  page: number
  total: number
  limit: number
  hrefForPage: (page: number) => string
}) {
  const lastPage = Math.ceil(total / limit)
  if (lastPage <= 1) return null

  return (
    <nav aria-label="Search results pages" className="flex items-center justify-between gap-3 pt-2">
      {page > 1 ? (
        <Link href={hrefForPage(page - 1)} rel="prev" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Previous
        </Link>
      ) : (
        <span />
      )}
      <p className="text-muted-foreground text-sm">
        Page {page} of {lastPage}
      </p>
      {page < lastPage ? (
        <Link href={hrefForPage(page + 1)} rel="next" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  )
}

function SearchPagination({ state, page, total, limit }: { state: ListingSearchUrlState; page: number; total: number; limit: number }) {
  return (
    <ResultsPagination page={page} total={total} limit={limit} hrefForPage={(target) => buildSearchHref(state, target)} />
  )
}

// Renders one SearchPageView. Errors and every empty state are distinct:
// a failed search never says "no listings".
export function SearchResults({ view, state, page, coverUrlByListingId, liveListingIds, ratingByListingId }: SearchResultsProps) {
  switch (view.kind) {
    case "empty_catalogue":
      return (
        <EmptyState
          icon={<SearchIcon />}
          title="Nothing published yet"
          description="Suppliers haven't listed any inventory yet. Check back soon."
        />
      )

    case "error":
      return (
        <EmptyState
          role="alert"
          icon={<AlertIcon />}
          title="Search isn't available right now"
          description="Something went wrong on our side while searching. Your search is saved in the address bar, so you can try again."
          action={
            <Link href={buildSearchHref(state, page)} className={buttonVariants()}>
              Try again
            </Link>
          }
        />
      )

    case "results": {
      const { items, total, offset, limit } = view.page
      const first = offset + 1
      const last = offset + items.length
      return (
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm" aria-live="polite">
            <span className="text-foreground font-semibold">{total === 1 ? "1 listing" : `${total} listings`}</span>
            {state.query ? ` for ${quoted(state.query)}` : ""}
            {total > items.length ? ` · showing ${first}–${last}` : ""}
          </p>
          <ListingGrid listings={items} coverUrlByListingId={coverUrlByListingId} liveListingIds={liveListingIds} ratingByListingId={ratingByListingId} />
          <SearchPagination state={state} page={page} total={total} limit={limit} />
        </div>
      )
    }

    case "alternatives": {
      const copy = describeAlternatives(state.query ?? "", view.interpretation)
      const { items, total, offset, limit } = view.page
      return (
        <div className="flex flex-col gap-6">
          <EmptyState icon={<SearchIcon />} title={copy.title} className="py-8" />
          <section aria-labelledby="search-alternatives-heading" className="flex flex-col gap-3">
            <div>
              <h2 id="search-alternatives-heading" className="text-base font-bold">
                {copy.heading}
              </h2>
              <p className="text-muted-foreground text-sm">
                {copy.description} {total === 1 ? "1 listing" : `${total} listings`}
                {total > items.length ? ` \u00b7 showing ${offset + 1}\u2013${offset + items.length}` : ""}
              </p>
            </div>
            <ListingGrid listings={items} coverUrlByListingId={coverUrlByListingId} liveListingIds={liveListingIds} ratingByListingId={ratingByListingId} />
            <SearchPagination state={state} page={page} total={total} limit={limit} />
          </section>
        </div>
      )
    }

    case "past_end":
      return (
        <EmptyState
          icon={<SearchIcon />}
          title="This page is past the end of the results"
          description={`There are ${view.total} matching listings across ${view.lastPage} ${view.lastPage === 1 ? "page" : "pages"}.`}
          action={
            <Link href={buildSearchHref(state, view.lastPage)} className={buttonVariants({ variant: "outline" })}>
              Go to the last page
            </Link>
          }
        />
      )

    case "filtered_out":
      return (
        <EmptyState
          icon={<SearchIcon />}
          title="No listings match your filters"
          description={`There are listings for ${quoted(state.query)}, but none that match every filter you've set.`}
          action={
            <Link href={clearFiltersHref(state)} className={buttonVariants({ variant: "outline" })}>
              Clear filters
            </Link>
          }
        />
      )

    case "no_filter_matches":
      return (
        <EmptyState
          icon={<SearchIcon />}
          title="No listings match these filters"
          description="Try widening the price range or choosing a different category or grade."
          action={
            <Link href={clearFiltersHref(state)} className={buttonVariants({ variant: "outline" })}>
              Clear filters
            </Link>
          }
        />
      )

    case "no_matches":
      return (
        <div className="flex flex-col gap-8">
          <EmptyState
            icon={<SearchIcon />}
            title={`No listings found for ${quoted(state.query)}`}
            description={
              view.filtersActive
                ? "Check the spelling or try a broader search. Your filters are still applied."
                : "Check the spelling, or try a brand, item type or category instead."
            }
            action={
              view.filtersActive ? (
                <Link href={clearFiltersHref(state)} className={buttonVariants({ variant: "outline" })}>
                  Clear filters
                </Link>
              ) : undefined
            }
          />
          {view.fallback.length > 0 && (
            <section aria-labelledby="search-fallback-heading" className="flex flex-col gap-3">
              <div>
                <h2 id="search-fallback-heading" className="text-base font-bold">
                  Recently added
                </h2>
                <p className="text-muted-foreground text-sm">
                  {view.filtersActive
                    ? `Not matches for ${quoted(state.query)}: the newest listings that fit your filters.`
                    : `Not matches for ${quoted(state.query)}: the newest listings on VintAI.`}
                </p>
              </div>
              <ListingGrid listings={view.fallback} coverUrlByListingId={coverUrlByListingId} liveListingIds={liveListingIds} ratingByListingId={ratingByListingId} />
            </section>
          )}
        </div>
      )
  }
}
