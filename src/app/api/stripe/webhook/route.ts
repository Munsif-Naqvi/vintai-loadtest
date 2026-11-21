import { NextResponse, type NextRequest } from 'next/server'
import { getStripeClient } from '@/lib/stripe/client'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import type { ConfirmPaidOutcome, InventoryClaimOutcome } from '@/features/orders/types'
import { PUBLIC_TAGS, refreshPublicData } from '@/lib/cache/public-cache'

type StripeClient = ReturnType<typeof getStripeClient>
type ServiceClient = ReturnType<typeof createServiceRoleClient>

// 'unresolved' returns 500 so Stripe redelivers (for up to 3 days). Safe:
// the claim returns 'already_claimed' and capture reuses its idempotency key.
type Settlement = 'settled' | 'unresolved'

// Called by Stripe with no user session: order RPCs are SECURITY DEFINER via
// the service role, and signature verification is what establishes trust.
//
// - A lost inventory race fails the order (never deletes it).
// - Paid only after capture is confirmed. A throwing capture() may have
//   succeeded, so the PaymentIntent is re-fetched; ambiguous = do nothing.
// - Anything unsettled is retried via redelivery; 'already_claimed' means
//   no second decrement, and capture resumes (recoverClaimedPayment).
// - mark_order_payment_failed() never fails an order holding stock, so a
//   late payment_failed can't override a capture. canceled releases stock.
// - A decline is terminal: the PaymentIntent is cancelled so retries fail
//   at Stripe, a retry authorized first is caught before claiming stock,
//   and one authorized later is cancelled (releaseHoldOnFailedOrder).
//   Terminal orders are never revived.
export async function POST(request: NextRequest) {
  const stripe = getStripeClient()
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET

  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET is not configured.')
    return NextResponse.json({ error: 'Webhook not configured.' }, { status: 500 })
  }

  const signature = request.headers.get('stripe-signature')

  if (!signature) {
    return NextResponse.json({ error: 'Missing signature.' }, { status: 400 })
  }

  const rawBody = await request.text()

  let event
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
  } catch {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 400 })
  }

  const supabase = createServiceRoleClient()

  if (event.type === 'payment_intent.amount_capturable_updated') {
    const paymentIntent = event.data.object as { id: string; last_payment_error?: unknown }

    // A decline ends the checkout even if this retry arrived first.
    const earlierAttempt = await findFailedPaymentAttempt(stripe, paymentIntent)

    if (earlierAttempt === 'unknown') {
      return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
    }

    if (earlierAttempt === 'failed') {
      const { data: failed, error: failError } = await supabase.rpc('mark_order_payment_failed', {
        p_stripe_payment_intent_id: paymentIntent.id,
      })

      if (failError) {
        console.error('mark_order_payment_failed (retry after a decline) failed:', failError)
        return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
      }

      if (Array.isArray(failed) && failed[0]?.updated === true) {
        // Pending with no stock: now Payment Failed; release the retry's hold.
        await cancelFailedOrderPaymentIntent(stripe, paymentIntent.id)
        return NextResponse.json({ received: true })
      }
      // Already settled or holds stock: handled by the claim outcomes below.
    }

    const { data, error } = await supabase.rpc('claim_inventory_for_payment_intent', {
      p_stripe_payment_intent_id: paymentIntent.id,
    })

    if (error) {
      console.error('claim_inventory_for_payment_intent failed:', error)
      return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
    }

    const outcome = (Array.isArray(data) ? data[0]?.outcome : undefined) as
      | InventoryClaimOutcome
      | undefined

    if (outcome === 'claimed') {
      // Stock changed: refresh the cached browsing pages now.
      refreshPublicData(PUBLIC_TAGS.listings)
      return settlementResponse(await captureAndConfirm(stripe, supabase, paymentIntent.id))
    } else if (outcome === 'already_claimed') {
      return settlementResponse(await recoverClaimedPayment(stripe, supabase, paymentIntent.id))
    } else if (outcome === 'insufficient_inventory') {
      try {
        await stripe.paymentIntents.cancel(paymentIntent.id)
      } catch (cancelError) {
        console.error(
          `Cancel failed for PaymentIntent ${paymentIntent.id} after losing the inventory race:`,
          cancelError
        )
      }
    } else if (outcome === 'not_pending') {
      await releaseHoldOnFailedOrder(stripe, paymentIntent.id)
    } else if (outcome === 'already_paid') {
      // Duplicate delivery after confirmation.
    } else {
      // Unexpected for a real order; 'not_found' = money held with no order.
      // Logged so it can't sit unnoticed.
      console.error(
        `claim_inventory_for_payment_intent returned unhandled outcome "${outcome}" for PaymentIntent ${paymentIntent.id} — no capture or cancel was attempted.`
      )
    }

    return NextResponse.json({ received: true })
  }

  if (event.type === 'payment_intent.payment_failed') {
    const paymentIntent = event.data.object as { id: string }

    const { data, error } = await supabase.rpc('mark_order_payment_failed', {
      p_stripe_payment_intent_id: paymentIntent.id,
    })

    if (error) {
      console.error('mark_order_payment_failed failed:', error)
      return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
    }

    // Only when this delivery failed the order: cancel the PaymentIntent so
    // retries fail at Stripe.
    if (Array.isArray(data) && data[0]?.updated === true) {
      await cancelFailedOrderPaymentIntent(stripe, paymentIntent.id)
    }

    return NextResponse.json({ received: true })
  }

  if (event.type === 'payment_intent.canceled') {
    const paymentIntent = event.data.object as { id: string }

    const { data, error } = await supabase.rpc('mark_order_payment_failed', {
      p_stripe_payment_intent_id: paymentIntent.id,
    })

    if (error) {
      console.error('mark_order_payment_failed (from canceled event) failed:', error)
      return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
    }

    const updated = Array.isArray(data) ? data[0]?.updated === true : false

    // Not updated: either the order holds stock (release it; a cancelled
    // PaymentIntent can't be captured) or it's already resolved (no-op).
    if (!updated) {
      const { error: releaseError } = await supabase.rpc('release_inventory_and_fail_order', {
        p_stripe_payment_intent_id: paymentIntent.id,
      })

      if (releaseError) {
        console.error('release_inventory_and_fail_order (from canceled event) failed:', releaseError)
        return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
      }
      // Released stock shows on the cached pages now.
      refreshPublicData(PUBLIC_TAGS.listings)
    }

    return NextResponse.json({ received: true })
  }

  return NextResponse.json({ received: true })
}

function settlementResponse(settlement: Settlement) {
  return settlement === 'settled'
    ? NextResponse.json({ received: true })
    : NextResponse.json({ error: 'Payment not settled yet.' }, { status: 500 })
}

// The idempotency key is fixed per PaymentIntent, so a retry can never
// capture twice.
async function captureAndConfirm(
  stripe: StripeClient,
  supabase: ServiceClient,
  paymentIntentId: string
): Promise<Settlement> {
  try {
    await stripe.paymentIntents.capture(
      paymentIntentId,
      {},
      { idempotencyKey: `capture_${paymentIntentId}` }
    )
  } catch (captureError) {
    console.error(
      `Capture call errored for PaymentIntent ${paymentIntentId} — checking authoritative state before taking any action:`,
      captureError
    )
    return reconcileAmbiguousCapture(stripe, supabase, paymentIntentId)
  }

  return confirmPaid(supabase, paymentIntentId)
}

// After a confirmed capture. If this DB call fails, redelivery reaches
// recoverClaimedPayment, sees 'succeeded' and confirms again.
async function confirmPaid(supabase: ServiceClient, paymentIntentId: string): Promise<Settlement> {
  const { data, error } = await supabase.rpc('confirm_order_paid', {
    p_stripe_payment_intent_id: paymentIntentId,
  })

  if (error) {
    console.error(
      `confirm_order_paid failed for PaymentIntent ${paymentIntentId} after a confirmed capture — payment succeeded but the order is not Paid yet; Stripe will redeliver:`,
      error
    )
    return 'unresolved'
  }

  const outcome = (Array.isArray(data) ? data[0]?.outcome : undefined) as ConfirmPaidOutcome | undefined
  if (outcome === 'invalid_state' || outcome === 'not_found') {
    // Captured but not Pending (or gone): retrying can't help; log for
    // manual reconciliation.
    console.error(
      `confirm_order_paid returned "${outcome}" for captured PaymentIntent ${paymentIntentId} — manual reconciliation required.`
    )
  }

  return 'settled'
}

// Capture definitively failed: give the stock back and fail the order
// (the RPC only acts on a Pending order holding stock, so it runs once).
async function releaseClaim(supabase: ServiceClient, paymentIntentId: string): Promise<Settlement> {
  const { error } = await supabase.rpc('release_inventory_and_fail_order', {
    p_stripe_payment_intent_id: paymentIntentId,
  })

  if (error) {
    console.error(
      `release_inventory_and_fail_order failed for PaymentIntent ${paymentIntentId} after a definitive capture failure; Stripe will redeliver:`,
      error
    )
    return 'unresolved'
  }

  refreshPublicData(PUBLIC_TAGS.listings)
  return 'settled'
}

// capture() threw and the outcome is unknown. Acts only on a definitive
// 'succeeded' or 'canceled'; guessing risks capturing without stock or the
// reverse. Otherwise stays unresolved so Stripe redelivers.
async function reconcileAmbiguousCapture(
  stripe: StripeClient,
  supabase: ServiceClient,
  paymentIntentId: string
): Promise<Settlement> {
  let authoritativeStatus: string
  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
    authoritativeStatus = paymentIntent.status
  } catch (retrieveError) {
    console.error(
      `Could not retrieve authoritative state for PaymentIntent ${paymentIntentId} after a capture error. Order remains Pending, inventory remains claimed, no action taken; Stripe will redeliver:`,
      retrieveError
    )
    return 'unresolved'
  }

  if (authoritativeStatus === 'succeeded') {
    return confirmPaid(supabase, paymentIntentId)
  }

  if (authoritativeStatus === 'canceled') {
    return releaseClaim(supabase, paymentIntentId)
  }

  console.error(
    `Ambiguous PaymentIntent state after a capture error: ${paymentIntentId} is "${authoritativeStatus}" — not a definitive success or failure. Order remains Pending, inventory remains claimed, no action taken; Stripe will redeliver.`
  )
  return 'unresolved'
}

// 'already_claimed': holds stock but not Paid (an earlier delivery failed
// partway). The live PaymentIntent says how far it got.
async function recoverClaimedPayment(
  stripe: StripeClient,
  supabase: ServiceClient,
  paymentIntentId: string
): Promise<Settlement> {
  let status: string
  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
    status = paymentIntent.status
  } catch (retrieveError) {
    console.error(
      `Could not retrieve PaymentIntent ${paymentIntentId} to recover a claimed order; Stripe will redeliver:`,
      retrieveError
    )
    return 'unresolved'
  }

  if (status === 'succeeded') {
    // Captured earlier; only the confirmation was lost.
    return confirmPaid(supabase, paymentIntentId)
  }

  if (status === 'canceled') {
    return releaseClaim(supabase, paymentIntentId)
  }

  if (status === 'requires_capture') {
    // Not captured yet: capture with the original idempotency key.
    return captureAndConfirm(stripe, supabase, paymentIntentId)
  }

  console.error(
    `PaymentIntent ${paymentIntentId} is "${status}" for a claimed, Pending order — not capturable and not final. No action taken; Stripe will redeliver.`
  )
  return 'unresolved'
}

// 'not_pending' (Payment Failed, Shipped or Completed). 'requires_capture'
// means money is held for an order that won't capture it (a retry that
// succeeded after a decline), so cancel it. Best-effort: Stripe releases
// the hold when the authorization expires anyway. Other states need nothing.
async function releaseHoldOnFailedOrder(
  stripe: StripeClient,
  paymentIntentId: string
): Promise<void> {
  let status: string
  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
    status = paymentIntent.status
  } catch (retrieveError) {
    console.error(
      `Could not retrieve PaymentIntent ${paymentIntentId} for a non-Pending order — an authorization may be held with no order to capture it. Manual check required:`,
      retrieveError
    )
    return
  }

  if (status !== 'requires_capture') {
    return
  }

  await cancelFailedOrderPaymentIntent(stripe, paymentIntentId)
}

// Best-effort and logged; a later authorization still reaches
// releaseHoldOnFailedOrder, and an uncaptured hold expires on its own.
async function cancelFailedOrderPaymentIntent(stripe: StripeClient, paymentIntentId: string): Promise<void> {
  try {
    await stripe.paymentIntents.cancel(
      paymentIntentId,
      {},
      { idempotencyKey: `cancel_failed_order_${paymentIntentId}` }
    )
  } catch (cancelError) {
    console.error(
      `Cancel failed for PaymentIntent ${paymentIntentId} of a Payment Failed order — a retry on it isn't blocked at Stripe, and any hold stays until it expires:`,
      cancelError
    )
  }
}

// Did this PaymentIntent already have a declined attempt? A decline leaves
// a 'failed' charge; last_payment_error covers failures with no charge
// (e.g. authentication). 'unknown' if Stripe can't be reached: nothing is
// claimed and Stripe redelivers.
async function findFailedPaymentAttempt(
  stripe: StripeClient,
  paymentIntent: { id: string; last_payment_error?: unknown }
): Promise<'failed' | 'none' | 'unknown'> {
  if (paymentIntent.last_payment_error != null) {
    return 'failed'
  }

  try {
    const charges = await stripe.charges.list({ payment_intent: paymentIntent.id, limit: 100 })
    return charges.data.some((charge) => charge.status === 'failed') ? 'failed' : 'none'
  } catch (listError) {
    console.error(
      `Could not list charges for PaymentIntent ${paymentIntent.id} to check for an earlier decline; nothing claimed, Stripe will redeliver:`,
      listError
    )
    return 'unknown'
  }
}
