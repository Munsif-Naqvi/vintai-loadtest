import type { ListingGrade } from './validation/create-listing'

// Shared by createListing/updateListing and the media actions. listingId
// and status are only set by createListing.
export type CreateListingResult =
  | { success: true; listingId?: string; status?: 'Draft' | 'Published' }
  | { success: false; error: string }

// Only the fields "My Listings" displays.
export interface Listing {
  id: string
  title: string
  brand: string
  category: string
  price: number
  available_quantity: number
  // For the workspace's "Lot of N" (available_quantity is remaining stock).
  pieces_per_bale: number
  declared_grade: ListingGrade
  status: 'Draft' | 'Published' | 'OutOfStock' | 'Archived'
  created_at: string
}

// status is display-only; editing never changes it.
export interface ListingDetail {
  id: string
  title: string
  description: string | null
  brand: string
  category: string
  pieces_per_bale: number
  price: number
  available_quantity: number
  declared_grade: ListingGrade
  status: 'Draft' | 'Published' | 'OutOfStock' | 'Archived'
}

// Mirrors public.listing_media.
export interface ListingMedia {
  id: string
  listing_id: string
  storage_path: string
  is_cover: boolean
  created_at: string
}

// Public-safe subset: no supplier_id or auth data. Public queries only
// return Published/OutOfStock rows.
export interface PublicListing {
  id: string
  title: string
  description: string | null
  brand: string
  category: string
  pieces_per_bale: number
  price: number
  available_quantity: number
  declared_grade: ListingGrade
  status: 'Published' | 'OutOfStock'
  created_at: string
  // The supplier's public display_name; null if unset.
  supplier_display_name: string | null
}

// The fields a listing card displays. Both PublicListing and
// ListingSearchItem satisfy it, so search results reuse the same card.
export type ListingCardData = Pick<
  PublicListing,
  | 'id'
  | 'title'
  | 'brand'
  | 'price'
  | 'declared_grade'
  | 'status'
  | 'supplier_display_name'
  | 'pieces_per_bale'
  | 'available_quantity'
  | 'created_at'
>

export interface PublicListingCover {
  listing_id: string
  storage_path: string
}

// One listing search hit, as returned by public.search_listings().
// Only public fields; matchTier is 3 strong / 2 full-text / 1 typo, or 0
// when there was no query (filter-only browse).
export interface ListingSearchItem {
  id: string
  title: string
  brand: string
  category: string
  price: number
  declared_grade: ListingGrade
  status: 'Published' | 'OutOfStock'
  available_quantity: number
  pieces_per_bale: number
  created_at: string
  supplier_display_name: string | null
  match_tier: 0 | 1 | 2 | 3
  relevance: number
}

// How search read the query (null when there was no query).
//   brand            the recognized brand, as written on a listing (e.g.
//                    "Levi's"); null if none was recognized
//   brandAmbiguous   two different brands were named, so none was assumed
//   terms            the non-brand words, normalized
//   relaxedTerms     alternatives only: the words alternatives match
//   unmatchedTerms   alternatives only: words that matched no listing
export interface SearchInterpretation {
  brand: string | null
  brandAmbiguous: boolean
  terms: string | null
  relaxedTerms: string | null
  unmatchedTerms: string[]
}

export interface ListingSearchPage {
  items: ListingSearchItem[]
  // Matches for the query + filters across all pages (known even when the
  // requested page is past the end).
  total: number
  limit: number
  offset: number
  // 'direct' matches satisfy the whole query; 'alternatives' are
  // near-misses and must never be presented as direct matches.
  scope: 'direct' | 'alternatives'
  interpretation: SearchInterpretation | null
}

// A failed search is never reported as zero matches: callers must handle
// `ok: false` (e.g. show an error state) separately from an empty page.
//   invalid_input  the input failed validation; the database was not called
//   unavailable    the database call failed or returned an unexpected shape
export type ListingSearchResult =
  | { ok: true; data: ListingSearchPage }
  | { ok: false; error: 'invalid_input' | 'unavailable' }

// One autocomplete suggestion, as GET /api/listings/suggest returns it:
// the minimum needed to show the option and open the listing.
export type ListingSuggestion = Pick<ListingSearchItem, 'id' | 'title' | 'brand' | 'category' | 'price' | 'status'>

// GET /api/listings/suggest response. `scope` says whether the suggestions
// match the whole query or are alternatives (only when nothing matches the
// whole query); alternatives carry the interpretation used to label them.
export interface ListingSuggestionsResponse {
  suggestions: ListingSuggestion[]
  scope: 'direct' | 'alternatives'
  interpretation: SearchInterpretation | null
}

// One "similar item", as returned by public.similar_listings(): the same
// public fields as a search hit, with the similarity score in place of
// the search match fields.
export type SimilarListingItem = Omit<ListingSearchItem, 'match_tier' | 'relevance'> & {
  similarity: number
}

export interface SimilarListingsPage {
  // The listing the results are similar to; null when the requested id is
  // missing, malformed or not a public listing (then items is empty).
  reference: { id: string; title: string } | null
  items: SimilarListingItem[]
  // Qualifying matches across all pages.
  total: number
  limit: number
  offset: number
}

// As ListingSearchResult: a failure is never reported as "no similar items".
export type SimilarListingsResult =
  | { ok: true; data: SimilarListingsPage }
  | { ok: false; error: 'invalid_input' | 'unavailable' }
