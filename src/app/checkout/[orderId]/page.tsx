import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getResumablePayment } from '@/features/orders/server/get-resumable-payment'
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
//
// getResumablePayment() is buyer-only (an explicit buyer_id filter, not
// RLS, which also lets the listing's supplier read the order) and only
// returns a client secret for a payable PaymentIntent that matches the
// order. This page is dynamic (cookie auth), so it is never cached.
export default async function CheckoutPage({ params }: CheckoutPageProps) {
  const { orderId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/sign-in')
  }

  const result = await getResumablePayment({ supabase, user }, orderId)

  if (!result.ok && result.reason === 'not_found') {
    notFound()
  }

  if (!result.ok) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <p className="text-destructive text-sm">
          This order could not be loaded for payment. Please contact support.
        </p>
      </div>
    )
  }

  const { payment, summary } = result

  // Already resolved: show the outcome without mounting Stripe Elements. A
  // failed payment attempt shows as Payment Failed straight away; the
  // webhook marks the order so shortly after, and the buyer starts a new
  // checkout either way.
  if (
    payment.orderStatus === 'Paid' ||
    payment.orderStatus === 'Payment Failed' ||
    payment.paymentAttemptFailed
  ) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <OrderResultDisplay status={payment.orderStatus === 'Paid' ? 'Paid' : 'Payment Failed'} />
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
  if (payment.orderStatus === 'Shipped' || payment.orderStatus === 'Completed') {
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

  // Pending, but the payment is already authorized or settling: nothing to
  // pay; the webhook decides the outcome.
  if (!payment.resumable || !payment.clientSecret) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <p className="text-muted-foreground text-sm">
          Your payment is being confirmed. Refresh this page in a moment to see the outcome.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6">
      <Card className="gap-2 py-4">
        <CardContent>
          <h1 className="text-lg font-semibold">{summary.listingTitle}</h1>
          <p className="text-muted-foreground text-sm">Quantity: {summary.quantity}</p>
          <p className="text-muted-foreground text-sm">
            Unit price: {formatPrice(summary.unitPrice)}
          </p>
          <p className="text-sm font-semibold">Total: {formatPrice(summary.totalPrice)}</p>
        </CardContent>
      </Card>

      <CheckoutForm orderId={summary.orderId} clientSecret={payment.clientSecret} />
    </div>
  )
}
