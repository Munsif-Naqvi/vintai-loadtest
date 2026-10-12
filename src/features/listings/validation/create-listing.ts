import { z } from 'zod'

// Constraints mirror the database:
// - pieces_per_bale > 0            (listings_pieces_per_bale_positive)
// - price >= 0                     (listings_price_non_negative)
// - available_quantity >= 0        (listings_available_quantity_non_negative)
// - declared_grade in ('A', 'B', 'C')   (public.listing_grade enum)
// status and supplier_id are set by the Server Action, never the client.
// Categories are an app-level restriction; category is plain TEXT in the DB.
export const LISTING_CATEGORIES = [
  'Shirts & T-Shirts',
  'Bottoms & Trousers',
  'Fleeces & Knitwears',
  'Jackets & Coats',
  'Sweatshirts & Hoodies',
  'Shorts',
  'Others',
] as const

// Mirrors the public.listing_grade enum.
export const LISTING_GRADES = ['A', 'B', 'C'] as const
export type ListingGrade = (typeof LISTING_GRADES)[number]

export const createListingSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(200),

  // An empty textarea submits '', normalized to undefined.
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