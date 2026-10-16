import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getResellerOrders } from '@/features/orders/queries/get-reseller-orders'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { ResellerOrderList } from '@/features/orders/components/reseller-order-list'

// Auth is enforced by the proxy; the shell comes from reseller/layout.tsx.
export default async function ResellerOrdersPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const orders = await getResellerOrders(supabase)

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
        Every order you've placed, newest first.
      </p>
      <ResellerOrderList orders={orders} coverUrlByListingId={coverUrlByListingId} />
    </div>
  )
}