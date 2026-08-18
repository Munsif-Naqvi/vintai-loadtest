'use client'

import { useEffect, useState } from 'react'
import { loadStripe, type Stripe } from '@stripe/stripe-js'
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js'
import { Button } from '@/components/ui/button'
import { getOrderStatus } from '../actions/get-order-status'
import { OrderResultDisplay } from './order-result-display'
import type { OrderStatus } from '../types'

interface CheckoutFormProps {
  orderId: string
  clientSecret: string
}

// NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is safe to expose to the browser —
// it is Stripe's publishable key, not the secret key (STRIPE_SECRET_KEY
// never leaves lib/stripe/client.ts, which is server-only). New env var
// this milestone requires; not previously configured in this project.
let stripePromise: Promise<Stripe | null> | null = null
function getStripePromise() {
  if (!stripePromise) {
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY as string)
  }
  return stripePromise
}

export function CheckoutForm({ orderId, clientSecret }: CheckoutFormProps) {
  return (
    <Elements stripe={getStripePromise()} options={{ clientSecret }}>
      <PaymentForm orderId={orderId} />
    </Elements>
  )
}

type FlowState = 'idle' | 'authorizing' | 'confirming' | 'client_declined'

const POLL_INTERVAL_MS = 2000

// Manual-capture semantics (the core requirement this component exists
// to satisfy): confirmPayment() succeeding only means the AUTHORIZATION
// went through — it does NOT mean the order is paid. The actual
// claim-then-capture sequence happens server-side, asynchronously, via
// the webhook. This component never declares Paid/Payment Failed based
// on confirmPayment()'s own result — only on polling the existing
// orders.status (getOrderStatus), the same field the webhook itself
// writes to. No second source of truth is introduced.
function PaymentForm({ orderId }: { orderId: string }) {
  const stripe = useStripe()
  const elements = useElements()

  const [flowState, setFlowState] = useState<FlowState>('idle')
  const [clientError, setClientError] = useState<string | null>(null)
  const [resolvedStatus, setResolvedStatus] = useState<OrderStatus | null>(null)

  useEffect(() => {
    if (flowState !== 'confirming') {
      return
    }

    let cancelled = false

    const interval = setInterval(async () => {
      const result = await getOrderStatus(orderId)
      if (cancelled || !result) {
        return
      }
      if (result.status === 'Paid' || result.status === 'Payment Failed') {
        setResolvedStatus(result.status)
      }
      // Any other status (still Pending, or the not-reachable-from-here
      // Fulfilled/Completed) — keep polling, nothing to show yet.
    }, POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [flowState, orderId])

  async function handleSubmit() {
    if (!stripe || !elements) {
      return
    }

    setClientError(null)
    setFlowState('authorizing')

    // redirect: 'if_required' keeps the buyer on this page and returns a
    // result object instead of navigating away — there is no separate
    // return_url page in this minimal UI to redirect back to.
    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
    })

    if (error) {
      // A genuine client-side/synchronous failure (e.g. a declined test
      // card) — shown directly, since no webhook will ever fire for a
      // confirmation that never reached that point. Distinct from the
      // "ambiguous" case: this is Stripe itself telling us clearly that
      // authorization did not succeed.
      setClientError(error.message ?? 'Payment could not be authorized.')
      setFlowState('client_declined')
      return
    }

    // Authorization succeeded (paymentIntent.status will be
    // 'requires_capture' for a manual-capture PaymentIntent — this is
    // expected, not an error). This does NOT mean the order is paid.
    // Moving to 'confirming' starts polling the authoritative backend
    // state instead of trusting this result as final.
    void paymentIntent
    setFlowState('confirming')
  }

  if (resolvedStatus === 'Paid' || resolvedStatus === 'Payment Failed') {
    return <OrderResultDisplay status={resolvedStatus} />
  }

  if (flowState === 'confirming') {
    return (
      <div className="rounded-md border border-input p-4">
        <p className="text-sm text-muted-foreground">
          Your payment is being confirmed. Please don&apos;t try again yet.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PaymentElement />

      {clientError && (
        <p role="alert" className="text-sm text-destructive">
          {clientError}
        </p>
      )}

      <Button
        type="button"
        onClick={handleSubmit}
        disabled={!stripe || !elements || flowState === 'authorizing'}
      >
        {flowState === 'authorizing' ? 'Authorizing…' : 'Pay / Authorize'}
      </Button>
    </div>
  )
}