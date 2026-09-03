import { notFound } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getOwnedOrder } from '@/features/orders/queries/get-owned-order'
import { ResellerOrderDetail } from '@/features/orders/components/reseller-order-detail'

interface ResellerOrderDetailPageProps {
  params: Promise<{ orderId: string }>
}

// Authentication/authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders, same as every
// other /reseller/* page. The REAL protection against a reseller
// accessing another reseller's order by changing the URL is
// getOwnedOrder's RLS-backed query (orders_select_buyer:
// buyer_id = auth.uid()), not this page — a nonexistent/not-owned order
// simply returns null and this page 404s, exactly the same outcome
// whether the order doesn't exist at all or just isn't this reseller's.
// This mirrors the supplier order detail page's exact security pattern.
//
// Refinement 14: this page previously rendered its own inline markup
// instead of the already-built, already-styled ResellerOrderDetail
// component (Card/OrderStatusPill, matching the supplier detail page's
// visual language) — that component existed but was never actually
// wired into this route. Swapped in here so both role's detail pages
// share one consistent design, and so the new OrderStatusTimeline
// (added inside ResellerOrderDetail) only has to be built once. No
// change to the data fetched or how it's authorized — getOwnedOrder is
// exactly the same call as before.
export default async function ResellerOrderDetailPage({
  params,
}: ResellerOrderDetailPageProps) {
  const { orderId } = await params
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">Unable to load your profile.</p>
      </main>
    )
  }

  const supabase = await createClient()
  const order = await getOwnedOrder(supabase, orderId)

  if (!order) {
    notFound()
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <ResellerOrderDetail order={order} />
    </div>
  )
}
