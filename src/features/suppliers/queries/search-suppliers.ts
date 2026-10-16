import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { SEARCH_QUERY_MAX_LENGTH, isSupplierId } from '@/features/listings/validation/search-listings'
import { publicAvatarUrl } from '../validation/public-avatar-url'
import type { PublicSupplierResult, SupplierSearchResult } from '../types'

// Both the directory and the profile read suppliers only through
// public.search_suppliers() (SECURITY DEFINER, returning id, display_name
// and avatar_url of Verified, active suppliers). Nothing here reads
// public.users directly, so no other user column can reach a page.

// Unknown keys are stripped: only these fields leave this module.
const rowSchema = z.object({
  id: z.string(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  match_tier: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).nullable(),
})

function characterCount(value: string): number {
  return Array.from(value).length
}

async function callSearchSuppliers(
  supabase: SupabaseClient,
  query: string | null,
  supplierId: string | null
): Promise<SupplierSearchResult> {
  const { data, error } = await supabase.rpc('search_suppliers', { p_query: query, p_supplier_id: supplierId })

  if (error) {
    // Logged server-side only; callers get a generic error.
    console.error('searchSuppliers: search_suppliers RPC failed:', error.code, error.message)
    return { ok: false, error: 'unavailable' }
  }

  const parsed = z.array(rowSchema).safeParse(data)
  if (!parsed.success) {
    console.error('searchSuppliers: unexpected search_suppliers response shape')
    return { ok: false, error: 'unavailable' }
  }

  return {
    ok: true,
    suppliers: parsed.data.map((row) => ({ ...row, avatar_url: publicAvatarUrl(row.avatar_url, row.id) })),
  }
}

// Directory search, in the database's order (match tier, then name, then
// id). A null query lists every eligible supplier.
export async function searchSuppliers(supabase: SupabaseClient, query: string | null): Promise<SupplierSearchResult> {
  if (query !== null && characterCount(query) > SEARCH_QUERY_MAX_LENGTH) {
    return { ok: false, error: 'invalid_input' }
  }
  return callSearchSuppliers(supabase, query, null)
}

// One supplier for /suppliers/[id]. A malformed id is simply not found
// (the database is not called).
export async function getPublicSupplierById(supabase: SupabaseClient, supplierId: string): Promise<PublicSupplierResult> {
  if (!isSupplierId(supplierId)) {
    return { ok: true, supplier: null }
  }
  const result = await callSearchSuppliers(supabase, null, supplierId.toLowerCase())
  if (!result.ok) {
    return { ok: false }
  }
  const supplier = result.suppliers[0]
  return { ok: true, supplier: supplier ? { id: supplier.id, display_name: supplier.display_name, avatar_url: supplier.avatar_url } : null }
}
