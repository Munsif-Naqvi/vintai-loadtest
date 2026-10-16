'use client'

import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/utils/utils'
import { formatPrice } from '@/lib/currency'
import {
  SEARCH_QUERY_MAX_LENGTH,
  buildSearchHref,
  normalizeSearchQuery,
  type ListingSearchUrlState,
} from '../validation/search-listings'
import { describeAlternatives } from './search-alternatives-copy'
import {
  nextActiveIndex,
  resolveEnter,
  useListingSuggestions,
  type FetchSuggestions,
  type SuggestState,
} from '../hooks/listing-suggestions'

interface ListingSearchBoxProps {
  // The current /listings state (filters and sort) to keep when the query
  // changes. Omitted on the homepage, where a search starts fresh.
  baseState?: Omit<ListingSearchUrlState, 'query'>
  initialQuery?: string | null
  size?: 'default' | 'large'
  // Tests inject a fake fetcher; the app uses the real endpoint.
  fetchSuggestions?: FetchSuggestions
}

function SearchGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  )
}

function statusMessage(state: SuggestState): string {
  switch (state.status) {
    case 'idle':
      return ''
    case 'loading':
      return 'Searching…'
    case 'error':
      return 'Suggestions are unavailable right now. Press Enter to search all listings.'
    case 'ready':
      if (state.suggestions.length === 0) return 'No quick matches. Press Enter to search all listings.'
      if (state.scope === 'alternatives' && state.interpretation) {
        const copy = describeAlternatives(state.query, state.interpretation)
        return `${copy.title}. ${copy.heading}: ${state.suggestions.length} available.`
      }
      return `${state.suggestions.length} ${state.suggestions.length === 1 ? 'suggestion' : 'suggestions'} available.`
  }
}

// The one listing search box, used on the homepage and above the /listings
// grid. Submitting (Enter, the Search button, or the "Search all listings"
// option) opens /listings with the query, keeping `baseState`'s filters
// and sort and resetting to page one. Picking a suggestion opens that
// listing. Without JavaScript it is still a working GET form.
export function ListingSearchBox({ baseState, initialQuery = null, size = 'default', fetchSuggestions }: ListingSearchBoxProps) {
  const router = useRouter()
  const id = useId()
  const listboxId = `${id}-listbox`
  const statusId = `${id}-status`
  const [query, setQuery] = useState(initialQuery ?? '')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const { state, update } = useListingSuggestions(fetchSuggestions)

  const suggestions = state.status === 'ready' || state.status === 'loading' ? state.suggestions : []
  // Alternatives (near-misses) get a heading so they can't be mistaken for
  // matches of the full query, e.g. other brands' hoodies for "puma hoodies".
  const alternativesCopy =
    state.status === 'ready' && state.scope === 'alternatives' && state.interpretation && suggestions.length > 0
      ? describeAlternatives(state.query, state.interpretation)
      : null
  const showList = open && state.status !== 'idle'
  // Suggestions, then one "Search all listings" option.
  const optionCount = showList ? suggestions.length + 1 : 0
  const optionId = (index: number) => `${id}-option-${index}`

  function searchAll() {
    const normalized = normalizeSearchQuery(query)
    setOpen(false)
    router.push(buildSearchHref({ ...baseState, query: normalized === '' ? null : normalized }, 1))
  }

  function openListing(listingId: string) {
    setOpen(false)
    router.push(`/listings/${listingId}`)
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const action = resolveEnter(showList ? activeIndex : -1, suggestions)
    if (action.type === 'open_listing') openListing(action.listingId)
    else searchAll()
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!showList) {
        setOpen(true)
        return
      }
      event.preventDefault()
      setActiveIndex((current) => nextActiveIndex(event.key as 'ArrowDown' | 'ArrowUp', current, optionCount))
    } else if ((event.key === 'Home' || event.key === 'End') && showList && activeIndex >= 0) {
      event.preventDefault()
      setActiveIndex((current) => nextActiveIndex(event.key as 'Home' | 'End', current, optionCount))
    } else if (event.key === 'Escape') {
      if (showList) {
        event.preventDefault()
        setOpen(false)
        setActiveIndex(-1)
      }
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const large = size === 'large'
  const normalizedQuery = normalizeSearchQuery(query)

  return (
    <form action="/listings" method="get" role="search" onSubmit={onSubmit} className="relative w-full">
      {/* Kept filters/sort for the no-JavaScript submit; never `page`. */}
      {baseState?.category && <input type="hidden" name="category" value={baseState.category} />}
      {baseState?.supplierId && <input type="hidden" name="supplier" value={baseState.supplierId} />}
      {baseState?.grade && <input type="hidden" name="grade" value={baseState.grade} />}
      {baseState?.minPrice != null && <input type="hidden" name="min" value={baseState.minPrice} />}
      {baseState?.maxPrice != null && <input type="hidden" name="max" value={baseState.maxPrice} />}
      {baseState?.inStockOnly && <input type="hidden" name="stock" value="1" />}
      {baseState?.sort && baseState.sort !== 'relevance' && <input type="hidden" name="sort" value={baseState.sort} />}

      <div className="border-foreground bg-background focus-within:ring-ring/50 flex items-center gap-2 rounded-full border-[1.5px] p-1 focus-within:ring-3">
        <div className="relative min-w-0 flex-1">
          <label htmlFor={`${id}-input`} className="sr-only">
            Search listings
          </label>
          <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2">
            <SearchGlyph />
          </span>
          <input
            id={`${id}-input`}
            name="q"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listboxId}
            aria-activedescendant={showList && activeIndex >= 0 ? optionId(activeIndex) : undefined}
            aria-describedby={statusId}
            autoComplete="off"
            enterKeyHint="search"
            maxLength={SEARCH_QUERY_MAX_LENGTH}
            placeholder="Search brands, items or categories"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(-1)
              setOpen(true)
              update(event.target.value)
            }}
            onFocus={() => {
              setOpen(true)
              update(query)
            }}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            className={cn(
              'placeholder:text-muted-foreground w-full min-w-0 bg-transparent pr-2 pl-10 outline-none',
              large ? 'h-12 text-base' : 'h-10 text-base md:text-sm'
            )}
          />
        </div>
        <button
          type="submit"
          className={cn(
            'bg-primary text-primary-foreground hover:bg-primary/88 shrink-0 rounded-full font-semibold',
            large ? 'h-12 px-6 text-base' : 'h-10 px-5 text-sm'
          )}
        >
          Search
        </button>
      </div>

      <p id={statusId} role="status" aria-live="polite" className="sr-only">
        {showList ? statusMessage(state) : ''}
      </p>

      <ul
        id={listboxId}
        role="listbox"
        aria-label="Listing suggestions"
        hidden={!showList}
        className="bg-popover text-popover-foreground border-border absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border p-1.5 shadow-lg"
      >
        {alternativesCopy && (
          <li role="presentation" className="px-3 pt-2 pb-1 text-xs">
            <span className="block font-semibold">{alternativesCopy.title}</span>
            <span className="text-muted-foreground block">{alternativesCopy.heading}</span>
          </li>
        )}
        {suggestions.map((suggestion, index) => (
          <li
            key={suggestion.id}
            id={optionId(index)}
            role="option"
            aria-selected={activeIndex === index}
            // Keep focus in the input so the click isn't lost to blur.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => openListing(suggestion.id)}
            onMouseMove={() => setActiveIndex(index)}
            className={cn(
              'flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm',
              activeIndex === index && 'bg-muted'
            )}
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">
                {suggestion.title}
                {alternativesCopy && <span className="sr-only"> (alternative, not a match for the full search)</span>}
              </span>
              <span className="text-muted-foreground block truncate text-xs">
                {suggestion.brand} &middot; {suggestion.category}
                {suggestion.status === 'OutOfStock' ? ' · Sold out' : ''}
              </span>
            </span>
            <span className="shrink-0 text-xs font-semibold">{formatPrice(suggestion.price)}</span>
          </li>
        ))}

        {showList && state.status === 'loading' && suggestions.length === 0 && (
          <li role="presentation" className="text-muted-foreground px-3 py-2 text-sm">
            Searching&hellip;
          </li>
        )}
        {showList && state.status === 'ready' && suggestions.length === 0 && (
          <li role="presentation" className="text-muted-foreground px-3 py-2 text-sm">
            No quick matches.
          </li>
        )}
        {showList && state.status === 'error' && (
          <li role="presentation" className="text-destructive px-3 py-2 text-sm">
            Suggestions are unavailable right now.
          </li>
        )}

        <li
          id={optionId(suggestions.length)}
          role="option"
          aria-selected={activeIndex === suggestions.length}
          onMouseDown={(event) => event.preventDefault()}
          onClick={searchAll}
          onMouseMove={() => setActiveIndex(suggestions.length)}
          className={cn(
            'border-border mt-1 cursor-pointer rounded-md border-t px-3 py-2 text-sm font-semibold',
            activeIndex === suggestions.length && 'bg-muted'
          )}
        >
          Search all listings for &ldquo;{normalizedQuery}&rdquo;
        </li>
      </ul>
    </form>
  )
}
