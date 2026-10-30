'use client'

import { useEffect, useRef, useState } from 'react'
import { loadStripe, type Stripe, type StripeError } from '@stripe/stripe-js'
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getOrderStatus } from '../actions/get-order-status'
import { OrderResultDisplay } from './order-result-display'
import type { OrderStatus } from '../types'

interface CheckoutFormProps {
  orderId: string
  clientSecret: string
  // Fires once when polling reaches Paid or Payment Failed, so the parent
  // can react without a second source of truth.
  onResolved?: (status: 'Paid' | 'Payment Failed') => void
}

// Publishable key; safe in the browser (the secret key stays in lib/stripe/client.ts).
let stripePromise: Promise<Stripe | null> | null = null
function getStripePromise() {
  if (!stripePromise) {
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY as string)
  }
  return stripePromise
}

export function CheckoutForm({ orderId, clientSecret, onResolved }: CheckoutFormProps) {
  return (
    <Elements stripe={getStripePromise()} options={{ clientSecret }}>
      <PaymentForm orderId={orderId} onResolved={onResolved} />
    </Elements>
  )
}

type FlowState = 'idle' | 'authorizing' | 'confirming' | 'client_error' | 'declined'

const POLL_INTERVAL_MS = 2000

// Manual capture: confirmPayment() succeeding only means the payment is
// authorized, not paid. The webhook claims inventory and captures. Paid /
// Payment Failed are only ever shown from polling orders.status.
//
// A real decline is final for this order: Stripe sends
// payment_intent.payment_failed and the webhook marks it Payment Failed,
// so a retry on the same PaymentIntent could never be captured (the
// webhook would cancel it). After a decline the form is replaced and the
// final status is polled; only errors with no payment attempt (e.g. an
// incomplete card number) leave the form open to try again.
function PaymentForm({
  orderId,
  onResolved,
}: {
  orderId: string
  onResolved?: (status: 'Paid' | 'Payment Failed') => void
}) {
  const stripe = useStripe()
  const elements = useElements()

  const [flowState, setFlowState] = useState<FlowState>('idle')
  const [clientError, setClientError] = useState<string | null>(null)
  const [resolvedStatus, setResolvedStatus] = useState<OrderStatus | null>(null)

  const hasNotifiedResolution = useRef(false)

  // Fires onResolved once; the ref guards against a parent passing a new
  // inline callback each render.
  useEffect(() => {
    if (
      (resolvedStatus === 'Paid' || resolvedStatus === 'Payment Failed') &&
      !hasNotifiedResolution.current
    ) {
      hasNotifiedResolution.current = true
      onResolved?.(resolvedStatus)
    }
  }, [resolvedStatus, onResolved])

  useEffect(() => {
    if (flowState !== 'confirming' && flowState !== 'declined') {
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
      // Still pending: keep polling.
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

    // Stay on this page (there's no return_url page).
    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
    })

    if (error) {
      setClientError(error.message ?? 'Payment could not be authorized.')
      setFlowState(isFailedPaymentAttempt(error) ? 'declined' : 'client_error')
      return
    }

    // Authorized (status 'requires_capture' is expected), not paid yet:
    // poll the backend for the real outcome.
    void paymentIntent
    setFlowState('confirming')
  }

  if (resolvedStatus === 'Paid' || resolvedStatus === 'Payment Failed') {
    return <OrderResultDisplay status={resolvedStatus} />
  }

  if (flowState === 'declined') {
    return (
      <Card className="py-5">
        <CardContent className="flex flex-col items-center gap-2 text-center">
          <p role="alert" className="text-destructive text-sm font-medium">
            {clientError}
          </p>
          <p className="text-muted-foreground text-sm">
            This payment can&apos;t be retried. Start a new checkout to use a different card.
          </p>
        </CardContent>
      </Card>
    )
  }

  if (flowState === 'confirming') {
    return (
      <Card className="py-5">
        <CardContent className="flex flex-col items-center gap-2 text-center">
          <div
            className="border-primary/25 border-t-primary size-6 animate-spin rounded-full border-2"
            aria-hidden="true"
          />
          <p className="text-muted-foreground text-sm">
            Your payment is being confirmed. Please don&apos;t try again yet.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="py-4">
        <CardContent>
          <PaymentElement />
        </CardContent>
      </Card>

      {clientError && (
        <p role="alert" className="text-destructive text-sm">
          {clientError}
        </p>
      )}

      <Button
        type="button"
        size="lg"
        onClick={handleSubmit}
        disabled={!stripe || !elements || flowState === 'authorizing'}
      >
        {flowState === 'authorizing' ? 'Authorizing…' : 'Pay / Authorize'}
      </Button>
    </div>
  )
}
// True when Stripe actually attempted the payment and it failed (card
// declined, 3DS failed), which means payment_intent.payment_failed is sent
// for this PaymentIntent.
export function isFailedPaymentAttempt(error: StripeError): boolean {
  return error.type === 'card_error' || Boolean(error.payment_intent?.last_payment_error)
}
