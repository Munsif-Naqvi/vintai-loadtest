import type { ListingGrade } from './validation/create-listing'

// Feature-level result type for listings workflows, mirroring the auth
// feature's AuthResult convention. Shared by createListing/updateListing
// and the listing_media actions (upload/delete/set-cover) — listingId
// and status are optional and only ever set by createListing:
// listingId since Refinement 4 (2026-08-28), so the create flow can act
// on the newly created listing without a second lookup; status since
// Refinement 6 (2026-08-28), so the New Listing page can confirm which
// status the listing was actually created with (Draft or Published,
// chosen by which submit button was used) without guessing at it
// client-side. Every other action's `{ success: true }` still satisfies
// this type unchanged.
export type CreateListingResult =
  | { success: true; listingId?: string; status?: 'Draft' | 'Published' }
  | { success: false; error: string }

// Minimal shape for "My Listings" — only the fields this slice displays.
// Not a full mirror of public.listings (e.g. id/description/pieces_per_bale
// are omitted here except where needed for rendering).
export interface Listing {
  id: string
  title: string
  brand: string
  category: string
  price: number
  available_quantity: number
  // Added (Stage 10 — Supplier Live Workspace migration): getMyListings
  // already scopes to the calling supplier, so this is a genuinely
  // existing column, not a new field — needed here so the workspace's
  // "Currently presenting" card can honestly show lot size ("Lot of 12"),
  // which available_quantity alone can't express (that's remaining
  // stock, not the original bale size).
  pieces_per_bale: number
  declared_grade: ListingGrade
  status: 'Draft' | 'Published' | 'OutOfStock' | 'Archived'
  created_at: string
}

// Shape for the edit surface: the editable fields plus id/status for
// context. status is included for display only — editing never changes it.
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

// Public/marketplace-safe subset of public.listings. Deliberately
// excludes supplier_id and anything supplier- or auth-related — this is
// what anonymous discovery is allowed to see. status is narrowed to just
// the two values a listing can actually have here (the queries that
// return this type only ever select Published/OutOfStock rows) — Draft
// and Archived are never reachable through the public queries at all.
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
  // Supplier's public.users.display_name, joined at read time (users is
  // publicly readable — see users_select_public RLS). Null when the
  // supplier hasn't set one, same as display_name itself is nullable.
  // Not supplier_id or anything else auth-related — only the one public
  // display field, preserving this type's existing public-safe boundary.
  supplier_display_name: string | null
}

// Cover image reference for a publicly discoverable listing. Only
// listing_id + storage_path — no supplier or other listing data.
export interface PublicListingCover {
  listing_id: string
  storage_path: string
}