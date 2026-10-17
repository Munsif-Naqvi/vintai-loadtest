import type { SupabaseClient } from '@supabase/supabase-js'
import { searchListings } from './search-listings'
import { LISTING_CATEGORIES } from '../validation/create-listing'
import { buildSearchHref, type ListingSearchInput, type SearchSort } from '../validation/search-listings'
import type { ListingSearchItem } from '../types'

// Desktop counts; mobile carousels show the first HOMEPAGE_MOBILE_LIMIT of
// these (a CSS cut, so one fetch serves both layouts).
export const NEW_ARRIVALS_LIMIT = 12
export const CATEGORY_SECTION_LIMIT = 8
export const HOMEPAGE_MOBILE_LIMIT = 5

export const NEW_ARRIVALS_TITLE = 'New Arrivals'
export const NEW_ARRIVALS_HREF = buildSearchHref({ sort: 'newest' })

type ListingCategory = (typeof LISTING_CATEGORIES)[number]

export interface HomepageListingSection {
  title: string
  // The /listings URL showing the same listings in the same order.
  viewAllHref: string
  listings: ListingSearchItem[]
}

export interface HomepageListingSections {
  // null when the query failed (never shown as an empty catalogue).
  newArrivals: HomepageListingSection | null
  // Categories with at least one public listing, in LISTING_CATEGORIES order.
  categories: HomepageListingSection[]
  // Categories whose query failed: unknown, so neither shown nor treated
  // as empty.
  failedCategories: ListingCategory[]
}

// A filter-free browse of search_listings(), exactly what /listings runs
// for the same URL, so the homepage and its View All page share public
// eligibility (Published/OutOfStock only, RLS applies) and ordering.
function browseInput(sort: SearchSort, limit: number, category: ListingCategory | null): ListingSearchInput {
  return {
    query: null,
    category,
    supplierId: null,
    brand: null,
    grade: null,
    minPrice: null,
    maxPrice: null,
    inStockOnly: false,
    sort,
    limit,
    offset: 0,
    scope: 'direct',
  }
}

// One bounded call for New Arrivals plus one per category, all in
// parallel: the number of queries is fixed by LISTING_CATEGORIES, never by
// the number of listings.
//   New Arrivals  sort 'newest' (created_at desc), as /listings?sort=newest
//   categories    the catalogue's default browse order ('relevance' with no
//                 query: in stock first, then newest), as /listings?category=…
export async function getHomepageListingSections(supabase: SupabaseClient): Promise<HomepageListingSections> {
  const [newArrivals, ...categoryResults] = await Promise.all([
    searchListings(supabase, browseInput('newest', NEW_ARRIVALS_LIMIT, null)),
    ...LISTING_CATEGORIES.map((category) =>
      searchListings(supabase, browseInput('relevance', CATEGORY_SECTION_LIMIT, category))
    ),
  ])

  const categories: HomepageListingSection[] = []
  const failedCategories: ListingCategory[] = []

  LISTING_CATEGORIES.forEach((category, index) => {
    const result = categoryResults[index]
    if (!result.ok) {
      failedCategories.push(category)
    } else if (result.data.items.length > 0) {
      categories.push({
        title: category,
        viewAllHref: buildSearchHref({ category }),
        listings: result.data.items,
      })
    }
  })

  return {
    newArrivals: newArrivals.ok
      ? { title: NEW_ARRIVALS_TITLE, viewAllHref: NEW_ARRIVALS_HREF, listings: newArrivals.data.items }
      : null,
    categories,
    failedCategories,
  }
}
