import { z } from 'zod'

// Mirrors the validation conventions established in the auth feature
// (src/features/auth/validation/*.ts). Constraints here match the
// database's own check constraints and enums — not invented rules:
// - pieces_per_bale > 0            (listings_pieces_per_bale_positive)
// - price >= 0                     (listings_price_non_negative)
// - available_quantity >= 0        (listings_available_quantity_non_negative)
// - declared_grade in ('A', 'B', 'C')   (public.listing_grade enum)
// status and supplier_id are intentionally NOT part of this schema — the
// client never supplies them; the Server Action sets both.
// Fixed set of supplier-selectable categories. category remains a plain
// TEXT column in the database (no schema change) — this is an
// application-level restriction, enforced here and mirrored by the <select>
// in CreateListingForm, not a database enum.
export const LISTING_CATEGORIES = [
  'Shirts & T-Shirts',
  'Bottoms & Trousers',
  'Fleeces & Knitwears',
  'Jackets & Coats',
  'Sweatshirts & Hoodies',
  'Shorts',
  'Others',
] as const

// Supplier-declared grade values — mirrors the public.listing_grade enum
// (C added 2026-10-08). Single source for the listings feature's grade
// type and the declared_grade validation below.
export const LISTING_GRADES = ['A', 'B', 'C'] as const
export type ListingGrade = (typeof LISTING_GRADES)[number]

export const createListingSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(200),

  // FormData submits an empty textarea as '', not null/undefined, so an
  // empty string is normalized to undefined for the nullable DB column.
  description: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),

  brand: z.string().trim().min(1, 'Brand is required.').max(120),

    category: z.enum(LISTING_CATEGORIES, {
    error: 'Please select a category.',
    }),

  pieces_per_bale: z.coerce
    .number({ error: 'Pieces per bale must be a number.' })
    .int('Pieces per bale must be a whole number.')
    .positive('Pieces per bale must be greater than 0.'),

  // Price of one bale.
  price: z.coerce
    .number({ error: 'Price must be a number.' })
    .min(0, 'Price cannot be negative.'),

  // Number of bales available.
  available_quantity: z.coerce
    .number({ error: 'Available quantity must be a number.' })
    .int('Available quantity must be a whole number.')
    .min(0, 'Available quantity cannot be negative.'),

  declared_grade: z.enum(LISTING_GRADES),
})

export type CreateListingSchemaInput = z.infer<typeof createListingSchema>