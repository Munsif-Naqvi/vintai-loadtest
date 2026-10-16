'use client'

import { useId, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { cn } from '@/utils/utils'
import { formatPrice, CURRENCY_DISPLAY_CODE } from '@/lib/currency'
import { LISTING_CATEGORIES, LISTING_GRADES } from '../validation/create-listing'
import {
  SEARCH_PRICE_MAX,
  SEARCH_SORTS,
  buildSearchHref,
  hasActiveSearchFilters,
  type ListingSearchUrlState,
  type SearchSort,
} from '../validation/search-listings'

type Panel = 'category' | 'grade' | 'price' | 'sort'

export function sortLabel(sort: SearchSort, hasQuery: boolean): string {
  switch (sort) {
    case 'relevance':
      // Without a query, "relevance" orders in-stock listings first, newest first.
      return hasQuery ? 'Best match' : 'In stock first'
    case 'newest':
      return 'Newest'
    case 'price_asc':
      return 'Price: low to high'
    case 'price_desc':
      return 'Price: high to low'
  }
}

function priceLabel(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return `${formatPrice(min)}–${formatPrice(max)}`
  if (min !== null) return `From ${formatPrice(min)}`
  if (max !== null) return `Up to ${formatPrice(max)}`
  return null
}

interface SearchFilterChipsProps {
  state: ListingSearchUrlState
  // The filtered supplier's public name, when state.supplierId is set and
  // the supplier is in the public directory; null shows a generic label.
  supplierName?: string | null
  // Lets tests render a panel open; the app starts with all closed.
  defaultOpenPanel?: Panel | null
}

// Filters and sort for /listings as one compact chip row: horizontally
// scrollable on small screens, wrapping on wider ones. Every option is a
// link to the resulting URL (built by buildSearchHref, which never keeps
// `page`), so filter changes reset pagination, keep the query, and work
// with refresh, sharing and back/forward.
export function SearchFilterChips({ state, supplierName = null, defaultOpenPanel = null }: SearchFilterChipsProps) {
  const router = useRouter()
  const id = useId()
  const [openPanel, setOpenPanel] = useState<Panel | null>(defaultOpenPanel)
  const [priceError, setPriceError] = useState<string | null>(null)
  const panelId = `${id}-panel`
  const hasQuery = state.query !== null
  const price = priceLabel(state.minPrice, state.maxPrice)

  function toggle(panel: Panel) {
    setPriceError(null)
    setOpenPanel((current) => (current === panel ? null : panel))
  }

  const close = () => setOpenPanel(null)

  function applyPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const read = (name: string) => {
      const raw = String(data.get(name) ?? '').trim()
      return raw === '' ? null : Number(raw)
    }
    const minPrice = read('min')
    const maxPrice = read('max')
    const invalid = [minPrice, maxPrice].some((value) => value !== null && (!Number.isFinite(value) || value < 0 || value > SEARCH_PRICE_MAX))
    if (invalid) {
      setPriceError(`Enter prices between 0 and ${SEARCH_PRICE_MAX.toLocaleString('en-GB')}.`)
      return
    }
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      setPriceError('The minimum price must not be above the maximum.')
      return
    }
    close()
    router.push(buildSearchHref({ ...state, minPrice, maxPrice }, 1))
  }

  const chipClass = (active: boolean, expanded = false) =>
    cn(
      'inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors',
      active ? 'border-primary bg-primary/10 text-foreground' : 'border-border bg-card text-foreground hover:bg-muted',
      expanded && 'ring-ring/50 ring-2'
    )

  const chipButton = (panel: Panel, label: string, active: boolean) => (
    <button
      type="button"
      aria-expanded={openPanel === panel}
      aria-controls={panelId}
      onClick={() => toggle(panel)}
      className={chipClass(active, openPanel === panel)}
    >
      {label}
      <span aria-hidden="true" className="text-muted-foreground text-xs">
        &#9662;
      </span>
    </button>
  )

  const optionLink = (href: string, label: string, selected: boolean) => (
    <Link
      key={href + label}
      href={href}
      onClick={close}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'inline-flex h-8 items-center rounded-full border px-3 text-sm whitespace-nowrap',
        selected ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:bg-muted'
      )}
    >
      {label}
    </Link>
  )

  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Filters and sorting"
        className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        {state.supplierId && (
          // Only set from a supplier profile's View All; removing it keeps
          // every other filter, the query and the sort.
          <Link
            href={buildSearchHref({ ...state, supplierId: null }, 1)}
            aria-label={`Remove supplier filter: ${supplierName ?? 'selected supplier'}`}
            className={chipClass(true)}
          >
            {supplierName ? `Supplier: ${supplierName}` : 'Selected supplier'}
            <span aria-hidden="true" className="text-muted-foreground text-xs">
              &#10005;
            </span>
          </Link>
        )}
        {chipButton('category', state.category ?? 'Category', state.category !== null)}
        {chipButton('grade', state.grade ? `Grade ${state.grade}` : 'Grade', state.grade !== null)}
        {chipButton('price', price ?? 'Price', price !== null)}
        <Link
          href={buildSearchHref({ ...state, inStockOnly: !state.inStockOnly }, 1)}
          aria-pressed={state.inStockOnly}
          className={chipClass(state.inStockOnly)}
        >
          {state.inStockOnly ? '✓ In stock only' : 'In stock only'}
        </Link>
        {chipButton('sort', `Sort: ${sortLabel(state.sort, hasQuery)}`, state.sort !== 'relevance')}
        {hasActiveSearchFilters(state) && (
          <Link href={buildSearchHref({ query: state.query, sort: state.sort }, 1)} className={chipClass(false)}>
            Clear filters
          </Link>
        )}
      </div>

      <div id={panelId} hidden={openPanel === null} className="border-border bg-card rounded-xl border p-3">
        {openPanel === 'category' && (
          <div className="flex flex-wrap gap-2" aria-label="Category">
            {optionLink(buildSearchHref({ ...state, category: null }, 1), 'All categories', state.category === null)}
            {LISTING_CATEGORIES.map((category) =>
              optionLink(buildSearchHref({ ...state, category }, 1), category, state.category === category)
            )}
          </div>
        )}

        {openPanel === 'grade' && (
          <div className="flex flex-wrap gap-2" aria-label="Grade">
            {optionLink(buildSearchHref({ ...state, grade: null }, 1), 'Any grade', state.grade === null)}
            {LISTING_GRADES.map((grade) => optionLink(buildSearchHref({ ...state, grade }, 1), `Grade ${grade}`, state.grade === grade))}
          </div>
        )}

        {openPanel === 'sort' && (
          <div className="flex flex-wrap gap-2" aria-label="Sort by">
            {SEARCH_SORTS.map((sort) => optionLink(buildSearchHref({ ...state, sort }, 1), sortLabel(sort, hasQuery), state.sort === sort))}
          </div>
        )}

        {openPanel === 'price' && (
          <form onSubmit={applyPrice} className="flex flex-wrap items-end gap-2" noValidate>
            <label className="flex flex-col gap-1 text-xs font-medium">
              Min ({CURRENCY_DISPLAY_CODE})
              <input
                name="min"
                type="number"
                inputMode="decimal"
                min={0}
                max={SEARCH_PRICE_MAX}
                step="0.01"
                defaultValue={state.minPrice ?? ''}
                className="border-input h-8 w-28 rounded-lg border bg-transparent px-2 text-base md:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium">
              Max ({CURRENCY_DISPLAY_CODE})
              <input
                name="max"
                type="number"
                inputMode="decimal"
                min={0}
                max={SEARCH_PRICE_MAX}
                step="0.01"
                defaultValue={state.maxPrice ?? ''}
                className="border-input h-8 w-28 rounded-lg border bg-transparent px-2 text-base md:text-sm"
              />
            </label>
            <button type="submit" className="bg-primary text-primary-foreground h-8 rounded-lg px-3 text-sm font-semibold">
              Apply
            </button>
            {price !== null && (
              <Link
                href={buildSearchHref({ ...state, minPrice: null, maxPrice: null }, 1)}
                onClick={close}
                className="text-muted-foreground h-8 px-2 text-sm leading-8 underline"
              >
                Clear price
              </Link>
            )}
            {priceError && (
              <p role="alert" className="text-destructive w-full text-xs">
                {priceError}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
