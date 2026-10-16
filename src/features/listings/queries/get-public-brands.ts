import type { SupabaseClient } from '@supabase/supabase-js'

export interface PublicBrand {
  // As written on listings (the most common spelling), e.g. "Levi's".
  name: string
  // Public listings carrying this brand.
  listingCount: number
}

export type PublicBrandsResult = { ok: true; brands: PublicBrand[] } | { ok: false }

// Upper bound on rows read to build the list; brands are counted from these.
const BRAND_SCAN_LIMIT = 2000

interface BrandRow {
  brand: string
  search_brand_compact: string | null
}

// Groups rows by the search's own normalized brand (so "Levis" and "Levi's"
// are one brand, matching how search recognizes brands), counts listings,
// and names each group by its most common spelling. Most listings first,
// then alphabetical. Pure, for testing.
export function groupBrands(rows: BrandRow[], limit: number): PublicBrand[] {
  const groups = new Map<string, { count: number; spellings: Map<string, number> }>()
  for (const row of rows) {
    const name = row.brand?.trim()
    if (!name) continue
    const key = row.search_brand_compact || name.toLowerCase()
    const group = groups.get(key) ?? { count: 0, spellings: new Map<string, number>() }
    group.count += 1
    group.spellings.set(name, (group.spellings.get(name) ?? 0) + 1)
    groups.set(key, group)
  }

  return [...groups.values()]
    .map((group) => {
      const [name] = [...group.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
      return { name, listingCount: group.count }
    })
    .sort((a, b) => b.listingCount - a.listingCount || a.name.localeCompare(b.name))
    .slice(0, limit)
}

// Brands of public listings (Published/OutOfStock, the same eligibility as
// search), for the homepage brand chips and the /listings Brand filter.
// The status filter is explicit because a signed-in supplier's own drafts
// are also visible to them under RLS.
export async function getPublicBrands(supabase: SupabaseClient, limit = 12): Promise<PublicBrandsResult> {
  const { data, error } = await supabase
    .from('listings')
    .select('brand, search_brand_compact')
    .in('status', ['Published', 'OutOfStock'])
    .limit(BRAND_SCAN_LIMIT)

  if (error || !data) return { ok: false }
  return { ok: true, brands: groupBrands(data as BrandRow[], limit) }
}
