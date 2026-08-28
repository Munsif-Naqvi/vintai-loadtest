import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getResellerOrders } from '@/features/orders/queries/get-reseller-orders'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { ResellerOrderList } from '@/features/orders/components/reseller-order-list'

// Kept thin, per Stage 2's explicit architecture goal:
// app route -> orders feature components -> shared UI primitives.
// The shell (nav/header) is already applied via reseller/layout.tsx
// (Stage 1B) — this file renders only the page's own content region.
// Authentication/authorization are enforced by the existing Proxy +
// authorizeRoute() before this page ever renders, unchanged from
// before this migration.
export default async function ResellerOrdersPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  // getResellerOrders is completely unchanged — same RLS-backed query
  // as before this migration, only how its result is rendered changed.
  const orders = await getResellerOrders(supabase)

  // Refinement 4 (2026-08-28): same "build a listing_id -> public URL
  // map once at the page level" pattern as the supplier-facing pages.
  // A reseller isn't the listing owner, so this relies on
  // listing_media_select_public — a listing that's since left
  // Published/OutOfStock (e.g. Archived) simply produces no row here,
  // same pre-existing limitation getPublishedListingCovers already has
  // for the marketplace grid, not something new introduced here.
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
      <h1 className="text-xl font-bold">My Orders</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Every order you've placed, newest first.
      </p>
      <ResellerOrderList orders={orders} coverUrlByListingId={coverUrlByListingId} />
    </div>
  )
}