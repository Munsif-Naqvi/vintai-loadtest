import Link from "next/link"
import { cn } from "@/utils/utils"
import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SEARCH_QUERY_MAX_LENGTH, buildSearchHref } from "@/features/listings/validation/search-listings"
import { ListingGrid } from "@/features/listings/components/listing-grid"
import { SUPPLIER_PREVIEW_LIMIT } from "@/features/listings/queries/get-supplier-listing-previews"
import type { ListingCardData } from "@/features/listings/types"
import { SupplierAvatar, supplierDisplayName } from "./supplier-avatar"
import { SupplierStatusBadge } from "./supplier-status-badge"
import { RatingSummary } from "@/features/reviews/components/rating-summary"
import type { SupplierRating } from "@/features/reviews/types"
import {
  buildSupplierDirectoryHref,
  supplierProfileHref,
  type SupplierDirectoryState,
} from "../validation/supplier-directory"
import type { SupplierDirectoryEntry, SupplierDirectoryView } from "../queries/get-supplier-directory"

interface SupplierDirectoryProps {
  state: SupplierDirectoryState
  view: SupplierDirectoryView
  // Up to SUPPLIER_PREVIEW_LIMIT public listings per supplier id; a
  // supplier without an entry shows no preview.
  previewsBySupplierId?: ReadonlyMap<string, ListingCardData[]>
  coverUrlByListingId?: Map<string, string>
  // Previewed listings presented live right now ("Live now" flag).
  liveListingIds?: ReadonlySet<string>
  // Supplier ratings (★ 4.9 (27)) by supplier id; suppliers without
  // reviews are absent and show no rating.
  ratingBySupplierId?: ReadonlyMap<string, SupplierRating>
}

interface SupplierCardProps {
  entry: SupplierDirectoryEntry
  previews: ListingCardData[]
  coverUrlByListingId: Map<string, string>
  liveListingIds?: ReadonlySet<string>
  rating: SupplierRating | null
}

// One supplier: the profile link (avatar, name, live/upcoming status; room
// for more supplier details later) and, when they have public listings, a
// preview of up to four of them ending in a View all link to
// /listings?supplier=<id> (newest first, as previewed).
// The card itself is not a link, so the listing cards (each its own link)
// are never nested inside another link.
function SupplierCard({ entry, previews, coverUrlByListingId, liveListingIds, rating }: SupplierCardProps) {
  const name = supplierDisplayName(entry.supplier.display_name)
  const shown = previews.slice(0, SUPPLIER_PREVIEW_LIMIT)
  const viewAllHref = buildSearchHref({ supplierId: entry.supplier.id, sort: "newest" })
  return (
    <li>
      <Card
        className={cn(
          "p-3.5",
          shown.length > 0 && "gap-4 lg:flex-row lg:items-start lg:gap-6 lg:p-4"
        )}
      >
        <div className={cn("flex min-w-0 flex-col gap-3", shown.length > 0 && "lg:w-64 lg:shrink-0")}>
          <Link
            href={supplierProfileHref(entry.supplier.id)}
            className="group focus-visible:ring-ring/50 -m-1 flex min-w-0 items-center gap-3 rounded-xl p-1 outline-none focus-visible:ring-3"
          >
            <SupplierAvatar displayName={entry.supplier.display_name} avatarUrl={entry.supplier.avatar_url} />
            <div className="flex min-w-0 flex-col items-start gap-1">
              {/* The rating sits beside the name; a long name truncates first. */}
              <div className="flex max-w-full min-w-0 items-center gap-2">
                <p className="min-w-0 truncate text-sm font-semibold underline-offset-4 group-hover:underline">{name}</p>
                {rating && <RatingSummary average={rating.average} count={rating.count} className="shrink-0" />}
              </div>
              <SupplierStatusBadge live={entry.live} upcoming={entry.upcoming} />
            </div>
          </Link>
        </div>
        {shown.length > 0 && (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <ListingGrid
                  listings={shown}
                  coverUrlByListingId={coverUrlByListingId}
                  mobileCarouselLimit={SUPPLIER_PREVIEW_LIMIT}
                  carouselLabel={`Listings from ${name}`}
                  carouselRowClassName="sm:grid-cols-4"
                  liveListingIds={liveListingIds}
                />
              </div>
              {/* From sm up: an arrow at the end of the row. */}
              <Link
                href={viewAllHref}
                aria-label={`View all listings from ${name}`}
                className="border-border hover:border-foreground focus-visible:ring-ring/50 hidden size-11 shrink-0 items-center justify-center rounded-full border bg-background text-lg outline-none transition-colors focus-visible:ring-3 sm:flex"
              >
                <span aria-hidden="true">→</span>
              </Link>
            </div>
            {/* Phones: the row scrolls sideways, so a text link under it. */}
            <Link
              href={viewAllHref}
              className="focus-visible:ring-ring/50 self-end rounded-sm text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 sm:hidden"
            >
              View all listings<span className="sr-only"> from {name}</span> <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </Card>
    </li>
  )
}

function emptyCopy(state: SupplierDirectoryState): { title: string; description: string } {
  if (state.query) {
    return {
      title: `No suppliers match “${state.query}”`,
      description: state.liveOnly
        ? "No supplier with a matching name is live right now."
        : "Check the spelling, or try part of the supplier's name.",
    }
  }
  if (state.liveOnly) {
    return { title: "No suppliers are live right now", description: "Browse every supplier, or check back soon." }
  }
  return { title: "No suppliers yet", description: "Verified suppliers will appear here." }
}

// The /suppliers page body: name search (a plain GET form, so the state
// lives in the URL), the optional "Live now" filter, and the results.
export function SupplierDirectory({
  state,
  view,
  previewsBySupplierId = new Map(),
  coverUrlByListingId = new Map(),
  liveListingIds,
  ratingBySupplierId,
}: SupplierDirectoryProps) {
  const chipClass = (active: boolean) =>
    cn(
      "inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors",
      active ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-foreground hover:bg-muted"
    )

  return (
    <div className="flex flex-col gap-4">
      <form action="/suppliers" method="get" role="search" className="flex gap-2">
        <label htmlFor="supplier-search" className="sr-only">
          Search suppliers by name
        </label>
        <Input
          id="supplier-search"
          type="search"
          name="q"
          defaultValue={state.query ?? ""}
          maxLength={SEARCH_QUERY_MAX_LENGTH}
          placeholder="Search suppliers by name"
          className="bg-card h-10 flex-1"
        />
        {state.liveOnly && <input type="hidden" name="live" value="1" />}
        <button type="submit" className={cn(buttonVariants(), "h-10 px-4")}>
          Search
        </button>
      </form>

      <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
        <Link
          href={buildSupplierDirectoryHref({ ...state, liveOnly: !state.liveOnly })}
          aria-pressed={state.liveOnly}
          className={chipClass(state.liveOnly)}
        >
          {state.liveOnly ? "✓ Live now" : "Live now"}
        </Link>
        {state.query && (
          <Link href={buildSupplierDirectoryHref({ ...state, query: null })} className={chipClass(false)}>
            Clear search
          </Link>
        )}
      </div>

      {view.kind === "error" ? (
        <EmptyState
          role="alert"
          title="Suppliers couldn't be loaded"
          description="This is on our end, not yours. Please try again."
          action={
            <Link href={buildSupplierDirectoryHref(state)} className={buttonVariants({ variant: "outline" })}>
              Try again
            </Link>
          }
        />
      ) : (
        <>
          {!view.sessionsAvailable && (
            <p role="status" className="text-muted-foreground text-sm">
              Live and upcoming session status is unavailable right now, so it isn&apos;t shown.
            </p>
          )}
          {view.entries.length === 0 ? (
            <EmptyState
              {...emptyCopy(state)}
              action={
                state.query || state.liveOnly ? (
                  <Link href="/suppliers" className={buttonVariants({ variant: "outline" })}>
                    Show all suppliers
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              <p className="text-muted-foreground text-sm">
                {view.entries.length} {view.entries.length === 1 ? "supplier" : "suppliers"}
              </p>
              {/* One supplier per row: room for a four-listing preview. */}
              <ul className="flex flex-col gap-3">
                {view.entries.map((entry) => (
                  <SupplierCard
                    key={entry.supplier.id}
                    entry={entry}
                    previews={previewsBySupplierId.get(entry.supplier.id) ?? []}
                    coverUrlByListingId={coverUrlByListingId}
                    liveListingIds={liveListingIds}
                    rating={ratingBySupplierId?.get(entry.supplier.id) ?? null}
                  />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}
