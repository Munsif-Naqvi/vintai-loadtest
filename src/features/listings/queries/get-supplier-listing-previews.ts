import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { LISTING_GRADES } from '../validation/create-listing'
import type { ListingCardData } from '../types'

// Listings shown per supplier on /suppliers.
export const SUPPLIER_PREVIEW_LIMIT = 4
// Supplier ids per request: keeps URLs short; requests scale with
// directory size / this, never one per supplier.
const SUPPLIER_IDS_PER_REQUEST = 100

export type SupplierListingPreviewsResult = { ok: true; bySupplierId: Map<string, ListingCardData[]> } | { ok: false }

const previewRowSchema = z.object({
  id: z.string(),
  display_name: z.string().nullable(),
  listings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      brand: z.string(),
      price: z.number(),
      declared_grade: z.enum(LISTING_GRADES),
      status: z.enum(['Published', 'OutOfStock']),
      available_quantity: z.number().int(),
      pieces_per_bale: z.number().int(),
      created_at: z.string(),
    })
  ),
})

// The card fields only, for the embedded listings.
const LISTING_FIELDS = 'id, title, brand, price, declared_grade, status, available_quantity, pieces_per_bale, created_at'

// Newest first (created_at, then id), as the supplier's View All orders
// them. One request per 100 suppliers with listings embedded; PostgREST
// applies the per-supplier limit and order, so at most 4 rows each leave
// the DB. Published/OutOfStock is explicit (as in search_listings), so a
// supplier's own drafts, which RLS lets them read, are never previewed.
export async function getSupplierListingPreviews(
  supabase: SupabaseClient,
  supplierIds: string[]
): Promise<SupplierListingPreviewsResult> {
  const ids = [...new Set(supplierIds)]
  if (ids.length === 0) return { ok: true, bySupplierId: new Map() }

  const chunks: string[][] = []
  for (let index = 0; index < ids.length; index += SUPPLIER_IDS_PER_REQUEST) {
    chunks.push(ids.slice(index, index + SUPPLIER_IDS_PER_REQUEST))
  }

  const responses = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from('users')
        .select(`id, display_name, listings!supplier_id(${LISTING_FIELDS})`)
        .in('id', chunk)
        .in('listings.status', ['Published', 'OutOfStock'])
        .order('created_at', { referencedTable: 'listings', ascending: false })
        .order('id', { referencedTable: 'listings', ascending: false })
        .limit(SUPPLIER_PREVIEW_LIMIT, { referencedTable: 'listings' })
    )
  )

  const bySupplierId = new Map<string, ListingCardData[]>()
  for (const { data, error } of responses) {
    if (error) {
      console.error('getSupplierListingPreviews: query failed:', error.code, error.message)
      return { ok: false }
    }
    const parsed = z.array(previewRowSchema).safeParse(data)
    if (!parsed.success) {
      console.error('getSupplierListingPreviews: unexpected response shape')
      return { ok: false }
    }
    for (const supplier of parsed.data) {
      if (supplier.listings.length === 0) continue
      bySupplierId.set(
        supplier.id,
        supplier.listings
          .slice(0, SUPPLIER_PREVIEW_LIMIT)
          .map((listing) => ({ ...listing, supplier_display_name: supplier.display_name }))
      )
    }
  }
  return { ok: true, bySupplierId }
}
