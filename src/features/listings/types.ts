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

export interface PublicListingCover {
  listing_id: string
  storage_path: string
}