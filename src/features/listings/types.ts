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