// Feature-level result type for listings workflows, mirroring the auth
// feature's AuthResult convention.

export type CreateListingResult =
  | { success: true }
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
  declared_grade: 'A' | 'B'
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
  declared_grade: 'A' | 'B'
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