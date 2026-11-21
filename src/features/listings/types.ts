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

// Satisfied by both PublicListing and ListingSearchItem, so search results
// reuse the listing card.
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

// matchTier: 3 strong, 2 full-text, 1 typo, 0 no query (filter-only browse).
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

// How search read the query (null with no query). brandAmbiguous: two
// brands were named, so none was assumed. relaxedTerms/unmatchedTerms are
// set for alternatives only.
export interface SearchInterpretation {
  brand: string | null
  brandAmbiguous: boolean
  terms: string | null
  relaxedTerms: string | null
  unmatchedTerms: string[]
}

export interface ListingSearchPage {
  items: ListingSearchItem[]
  // Across all pages (known even past the last page).
  total: number
  limit: number
  offset: number
  // 'alternatives' are near-misses: never present them as direct matches.
  scope: 'direct' | 'alternatives'
  interpretation: SearchInterpretation | null
}

// A failure is never reported as zero matches. invalid_input: the DB wasn't
// called; unavailable: the call failed or returned an unexpected shape.
export type ListingSearchResult =
  | { ok: true; data: ListingSearchPage }
  | { ok: false; error: 'invalid_input' | 'unavailable' }

export type ListingSuggestion = Pick<ListingSearchItem, 'id' | 'title' | 'brand' | 'category' | 'price' | 'status'>

// `scope` 'alternatives' only when nothing matches the whole query; they
// carry the interpretation used to label them.
export interface ListingSuggestionsResponse {
  suggestions: ListingSuggestion[]
  scope: 'direct' | 'alternatives'
  interpretation: SearchInterpretation | null
}

// A similar_listings() hit: search-hit fields with a similarity score.
export type SimilarListingItem = Omit<ListingSearchItem, 'match_tier' | 'relevance'> & {
  similarity: number
}

export interface SimilarListingsPage {
  // null when the id is missing, malformed or not public (items is empty).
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
