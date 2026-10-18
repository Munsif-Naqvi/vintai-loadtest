import { notFound } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getOwnedOrder } from '@/features/orders/queries/get-owned-order'
import { ResellerOrderDetail } from '@/features/orders/components/reseller-order-detail'
import { getOwnOrderReviews } from '@/features/reviews/queries/get-reviews'
import { OrderReviewCard } from '@/features/reviews/components/order-review-card'

interface ResellerOrderDetailPageProps {
  params: Promise<{ orderId: string }>
}

// The proxy handles auth; getOwnedOrder's RLS-backed query
// (buyer_id = auth.uid()) is what stops access to another reseller's
// order. Missing or not owned both 404.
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

  // Completed purchases can be reviewed once (submit_order_reviews()
  // re-checks the status, ownership and duplicates on the server).
  const reviews = order.status === 'Completed' ? await getOwnOrderReviews(supabase, order.id) : null

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <ResellerOrderDetail
        order={order}
        review={reviews ? <OrderReviewCard orderId={order.id} reviews={reviews} /> : null}
      />
    </div>
  )
}
