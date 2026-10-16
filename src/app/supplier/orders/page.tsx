import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getSupplierOrders } from '@/features/orders/queries/get-supplier-orders'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { SupplierOrdersList } from '@/features/orders/components/supplier-orders-list'

// Auth is enforced by the proxy. getSupplierOrders relies on
// orders_select_supplier RLS.
export default async function SupplierOrdersPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const orders = await getSupplierOrders(supabase)

  // Own orders, so covers resolve even for since-archived listings. A
  // Record rather than a Map, since it's passed to a Client Component.
  const covers = await getListingCoversByIds(
    supabase,
    orders.map((order) => order.listing_id)
  )
  const coverUrlByListingId = Object.fromEntries(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from('listing-media').getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold content:text-4xl">Orders</h1>
        <p className="text-muted-foreground text-sm">
          Every order across your listings, newest first.
        </p>
      </div>

      <SupplierOrdersList orders={orders} coverUrlByListingId={coverUrlByListingId} />
    </div>
  )
}
