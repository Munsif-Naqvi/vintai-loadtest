import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getOwnedOrder } from '@/features/orders/queries/get-owned-order'
import { getStripeClient } from '@/lib/stripe/client'
import { formatPrice } from '@/lib/currency'
import { Card, CardContent } from '@/components/ui/card'
import { CheckoutForm } from '@/features/orders/components/checkout-form'
import { OrderResultDisplay } from '@/features/orders/components/order-result-display'

interface CheckoutPageProps {
  params: Promise<{ orderId: string }>
}

// Deliberately minimal — this is the integration/test UI for F1, not
// final checkout UX (no order history, no saved payment methods, no
// multi-item support).
//
// Takes only orderId in the URL, not a client_secret — the client secret
// is re-retrieved from Stripe server-side on every load, using the
// order's already-stored stripe_payment_intent_id. Stripe's retrieve()
// call returns the same client_secret every time for a given
// PaymentIntent, so this makes the page safely reloadable: refreshing
// never creates a new PaymentIntent or a new order, since
// initiatePurchase is never called from here (only from the Buy Now
// button, exactly once — see start-checkout.ts).
export default async function CheckoutPage({ params }: CheckoutPageProps) {
  const { orderId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/sign-in')
  }

  const order = await getOwnedOrder(supabase, orderId)

  if (!order) {
    notFound()
  }

  // Terminal states are shown directly — no reason to mount Stripe
  // Elements for an order that's already resolved (e.g. the buyer
  // revisits an old checkout link, or refreshes after the webhook has
  // already finished processing).
  if (order.status === 'Paid' || order.status === 'Payment Failed') {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
        <OrderResultDisplay status={order.status} />
        <Link
          href="/listings"
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        >
          ← Back to marketplace
        </Link>
      </main>
    )
  }

  // 'Shipped'/'Completed' are not reachable from this checkout flow at
  // all in F1 (nothing here progresses an order that far) — included
  // only so this switch is exhaustive against the full existing
  // OrderStatus type without a default-case fallthrough hiding a real
  // gap.
  if (order.status === 'Shipped' || order.status === 'Completed') {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
        <OrderResultDisplay status="Paid" />
        <Link
          href="/listings"
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        >
          ← Back to marketplace
        </Link>
      </main>
    )
  }

  // order.status === 'Pending' from here on.
  const stripe = getStripeClient()
  const paymentIntent = await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id)

  if (!paymentIntent.client_secret) {
    // Should not happen for a manual-capture PaymentIntent that hasn't
    // been captured/cancelled yet — surfaced explicitly rather than
    // silently rendering a broken payment form.
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
        <p className="text-destructive text-sm">
          This order could not be loaded for payment. Please contact support.
        </p>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-6 px-4 py-10">
      <Card className="gap-2 py-4">
        <CardContent>
          <h1 className="text-lg font-semibold">{order.listing_title}</h1>
          <p className="text-muted-foreground text-sm">Quantity: {order.quantity}</p>
          <p className="text-muted-foreground text-sm">
            Unit price: {formatPrice(order.unit_price)}
          </p>
          <p className="text-sm font-semibold">Total: {formatPrice(order.total_price)}</p>
        </CardContent>
      </Card>

      <CheckoutForm orderId={order.id} clientSecret={paymentIntent.client_secret} />
    </main>
  )
}