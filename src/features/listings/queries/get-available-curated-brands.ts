import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { brandMatchNames, CURATED_BRANDS, type CuratedBrand } from '../data/curated-brands'

export type AvailableCuratedBrandsResult = { ok: true; brands: CuratedBrand[] } | { ok: false }

const availableNamesSchema = z.array(z.string())

// The active curated brands that have at least one public listing
// (Published/OutOfStock), in registry order: the homepage brand carousel
// and the /listings Brand chip. One call to
// public.curated_brand_availability(), which matches the same way the
// /listings?brand= filter does (search_listings p_brands), so a brand is
// shown exactly when its filter has results. Only brand names come back,
// never listing or supplier data.
export async function getAvailableCuratedBrands(supabase: SupabaseClient): Promise<AvailableCuratedBrandsResult> {
  const active = CURATED_BRANDS.filter((brand) => brand.active)
  if (active.length === 0) return { ok: true, brands: [] }

  const { data, error } = await supabase.rpc('curated_brand_availability', {
    p_brands: active.flatMap(brandMatchNames),
  })
  if (error) {
    console.error('getAvailableCuratedBrands: curated_brand_availability RPC failed:', error.code, error.message)
    return { ok: false }
  }

  const parsed = availableNamesSchema.safeParse(data)
  if (!parsed.success) {
    console.error('getAvailableCuratedBrands: unexpected curated_brand_availability response shape')
    return { ok: false }
  }

  const available = new Set(parsed.data)
  return { ok: true, brands: active.filter((brand) => brandMatchNames(brand).some((name) => available.has(name))) }
}
