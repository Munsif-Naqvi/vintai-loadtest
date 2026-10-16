import { z } from 'zod'
import { LISTING_GRADES } from '../validation/create-listing'

// The public listing fields every listing RPC returns (search_listings,
// similar_listings). Unknown keys are stripped, so even if a function
// later returns more, only these fields leave the query modules.
export const publicListingItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  brand: z.string(),
  category: z.string(),
  price: z.number(),
  declared_grade: z.enum(LISTING_GRADES),
  status: z.enum(['Published', 'OutOfStock']),
  available_quantity: z.number().int(),
  pieces_per_bale: z.number().int(),
  created_at: z.string(),
  supplier_display_name: z.string().nullable(),
})
