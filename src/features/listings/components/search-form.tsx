import Link from "next/link"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { buttonVariants } from "@/components/ui/button"
import { CURRENCY_DISPLAY_CODE } from "@/lib/currency"
import { LISTING_CATEGORIES, LISTING_GRADES } from "../validation/create-listing"
import {
  SEARCH_PRICE_MAX,
  SEARCH_QUERY_MAX_LENGTH,
  buildSearchHref,
  hasActiveSearchFilters,
  type ListingSearchUrlState,
  type SearchSort,
} from "../validation/search-listings"

const SORT_LABELS: Record<SearchSort, string> = {
  relevance: "Best match",
  newest: "Newest",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
}

// Matches the Input primitive's look for the native selects.
const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"

interface SearchFormProps {
  state: ListingSearchUrlState
}

// A plain GET form: submitting writes the query, filters and sort into the
// URL (refreshable, shareable, back-button friendly) and works without
// JavaScript. It never sends `page`, so any change starts again on page 1.
export function SearchForm({ state }: SearchFormProps) {
  return (
    <form action="/search" method="get" role="search" className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Label htmlFor="search-q" className="sr-only">
          Search listings
        </Label>
        <Input
          id="search-q"
          name="q"
          type="search"
          defaultValue={state.query ?? ""}
          maxLength={SEARCH_QUERY_MAX_LENGTH}
          placeholder="Search by brand, item or category"
          autoComplete="off"
          className="h-9"
        />
        <button type="submit" className={buttonVariants({ className: "h-9 px-4" })}>
          Search
        </button>
      </div>

      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
        <legend className="sr-only">Filters and sorting</legend>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="search-category">Category</Label>
          <select id="search-category" name="category" defaultValue={state.category ?? ""} className={SELECT_CLASS}>
            <option value="">All categories</option>
            {LISTING_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="search-grade">Grade</Label>
          <select id="search-grade" name="grade" defaultValue={state.grade ?? ""} className={SELECT_CLASS}>
            <option value="">Any grade</option>
            {LISTING_GRADES.map((grade) => (
              <option key={grade} value={grade}>
                Grade {grade}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="search-min">Min price ({CURRENCY_DISPLAY_CODE})</Label>
          <Input
            id="search-min"
            name="min"
            type="number"
            inputMode="decimal"
            min={0}
            max={SEARCH_PRICE_MAX}
            step="0.01"
            defaultValue={state.minPrice ?? ""}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="search-max">Max price ({CURRENCY_DISPLAY_CODE})</Label>
          <Input
            id="search-max"
            name="max"
            type="number"
            inputMode="decimal"
            min={0}
            max={SEARCH_PRICE_MAX}
            step="0.01"
            defaultValue={state.maxPrice ?? ""}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="search-sort">Sort by</Label>
          <select id="search-sort" name="sort" defaultValue={state.sort} className={SELECT_CLASS}>
            {(Object.keys(SORT_LABELS) as SearchSort[]).map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 lg:h-8">
          <input
            id="search-stock"
            name="stock"
            type="checkbox"
            value="1"
            defaultChecked={state.inStockOnly}
            className="accent-primary size-4"
          />
          <Label htmlFor="search-stock">In stock only</Label>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          Apply filters
        </button>
        {hasActiveSearchFilters(state) && (
          <Link
            href={buildSearchHref({ query: state.query, sort: state.sort })}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Clear filters
          </Link>
        )}
      </div>
    </form>
  )
}
