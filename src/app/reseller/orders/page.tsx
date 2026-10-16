import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { searchResellerOrders } from '@/features/orders/queries/search-reseller-orders'
import {
  buildResellerOrdersHref,
  hasActiveResellerOrderFilters,
  parseResellerOrderFilters,
} from '@/features/orders/validation/reseller-order-filters'
import { ResellerOrderFilters } from '@/features/orders/components/reseller-order-filters'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { ResellerOrderList } from '@/features/orders/components/reseller-order-list'

interface ResellerOrdersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

// Auth is enforced by the proxy; the shell comes from reseller/layout.tsx.
// Filters (status, search) live in the URL and are applied in the query,
// which is always scoped to this reseller's own orders.
export default async function ResellerOrdersPage({ searchParams }: ResellerOrdersPageProps) {
  const filters = parseResellerOrderFilters(await searchParams)
  const filtersActive = hasActiveResellerOrderFilters(filters)
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const result = await searchResellerOrders(supabase, profile.id, filters)

  // A failed query is an error (error.tsx, with retry), never "no orders".
  if (!result.ok) {
    throw new Error('Your orders could not be loaded.')
  }
  const orders = result.orders

  // Relies on listing_media_select_public, so a listing that has since
  // been archived shows no cover.
  const covers = await getListingCoversByIds(
    supabase,
    orders.map((order) => order.listing_id)
  )
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from('listing-media').getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-3xl font-extrabold content:text-4xl">My Orders</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Every order you&apos;ve placed, newest first.
      </p>
      <div className="mb-2">
        <ResellerOrderFilters key={buildResellerOrdersHref(filters)} filters={filters} />
      </div>
      <ResellerOrderList
        orders={orders}
        coverUrlByListingId={coverUrlByListingId}
        filtersActive={filtersActive}
        resetHref={buildResellerOrdersHref({})}
      />
    </div>
  )
}