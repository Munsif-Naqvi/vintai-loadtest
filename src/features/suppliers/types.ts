// A supplier as the public directory shows them, from
// public.search_suppliers(): only these fields ever leave the database.
// avatar_url is null unless it is this supplier's own uploaded avatar
// (see validation/public-avatar-url.ts).
export interface PublicSupplier {
  id: string
  display_name: string | null
  avatar_url: string | null
}

// match_tier: 3 exact name, 2 whole-name prefix, 1 word prefix/substring,
// 0 typo; null when there was no query.
export interface SupplierSearchHit extends PublicSupplier {
  match_tier: 0 | 1 | 2 | 3 | null
}

// A failed search is never reported as zero suppliers.
//   invalid_input  the input failed validation; the database was not called
//   unavailable    the database call failed or returned an unexpected shape
export type SupplierSearchResult =
  | { ok: true; suppliers: SupplierSearchHit[] }
  | { ok: false; error: 'invalid_input' | 'unavailable' }

// One supplier by id: `supplier: null` means unknown or not publicly
// listed (the profile 404s); `ok: false` means the lookup failed.
export type PublicSupplierResult = { ok: true; supplier: PublicSupplier | null } | { ok: false }
