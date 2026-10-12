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

// Resume/reload page for an existing order. The client secret is
// re-fetched from Stripe on each load (it's stable per PaymentIntent),
// so refreshing never creates a new PaymentIntent or order.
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

  // Already resolved: show the outcome without mounting Stripe Elements.
  if (order.status === 'Paid' || order.status === 'Payment Failed') {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <OrderResultDisplay status={order.status} />
        <Link
          href="/listings"
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        >
          ← Back to marketplace
        </Link>
      </div>
    )
  }

  // Unreachable from checkout; kept so the checks are exhaustive.
  if (order.status === 'Shipped' || order.status === 'Completed') {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <OrderResultDisplay status="Paid" />
        <Link
          href="/listings"
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        >
          ← Back to marketplace
        </Link>
      </div>
    )
  }

  // Pending from here on.
  const stripe = getStripeClient()
  const paymentIntent = await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id)

  if (!paymentIntent.client_secret) {
    // Unexpected for an uncaptured manual-capture PaymentIntent; surface it.
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <p className="text-destructive text-sm">
          This order could not be loaded for payment. Please contact support.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6">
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
    </div>
  )
}