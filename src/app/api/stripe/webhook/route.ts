import { NextResponse, type NextRequest } from 'next/server'
import { getStripeClient } from '@/lib/stripe/client'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import type { InventoryClaimOutcome } from '@/features/orders/types'

// Stripe calls this server-to-server with no user session, so the order
// RPCs are SECURITY DEFINER and called with the service role. Signature
// verification is what establishes trust; payment state comes only from
// verified Stripe events.
//
// - A lost inventory race marks the order 'Payment Failed' (never deleted).
// - An order is marked Paid only once capture is positively confirmed. A
//   throwing capture() may still have succeeded, so the PaymentIntent is
//   re-fetched first and nothing is done while it's ambiguous.
// - mark_order_payment_failed() never fails an order that has claimed
//   inventory, so a late payment_failed can't override a capture in
//   progress. payment_intent.canceled releases a claimed order instead.
// - A decline followed by a successful retry on the same PaymentIntent
//   authorizes an order that payment_intent.payment_failed already marked
//   'Payment Failed'. Terminal orders aren't revived; the new hold is
//   cancelled instead (see releaseHoldOnFailedOrder).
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
    const paymentIntent = event.data.object as { id: string }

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
      try {
        await stripe.paymentIntents.capture(
          paymentIntent.id,
          {},
          { idempotencyKey: `capture_${paymentIntent.id}` }
        )

        const { error: confirmError } = await supabase.rpc('confirm_order_paid', {
          p_stripe_payment_intent_id: paymentIntent.id,
        })

        if (confirmError) {
          console.error(
            `confirm_order_paid failed for PaymentIntent ${paymentIntent.id} after a successful capture — payment succeeded but the order was not marked Paid:`,
            confirmError
          )
        }
      } catch (captureError) {
        console.error(
          `Capture call errored for PaymentIntent ${paymentIntent.id} — checking authoritative state before taking any action:`,
          captureError
        )

        await reconcileAmbiguousCapture(stripe, supabase, paymentIntent.id)
      }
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
    } else {
      // Never expected for a fresh delivery on a real order. 'not_found'
      // means money is authorized with no matching order. Logged so an
      // authorization can't silently sit forever.
      console.error(
        `claim_inventory_for_payment_intent returned unhandled outcome "${outcome}" for PaymentIntent ${paymentIntent.id} — no capture or cancel was attempted.`
      )
    }

    return NextResponse.json({ received: true })
  }

  if (event.type === 'payment_intent.payment_failed') {
    const paymentIntent = event.data.object as { id: string }

    const { error } = await supabase.rpc('mark_order_payment_failed', {
      p_stripe_payment_intent_id: paymentIntent.id,
    })

    if (error) {
      console.error('mark_order_payment_failed failed:', error)
      return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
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

    // Not updated: the order may have claimed inventory (then a cancelled
    // PaymentIntent can never be captured, so give it back) or already be
    // resolved (the RPC is then a no-op).
    if (!updated) {
      const { error: releaseError } = await supabase.rpc('release_inventory_and_fail_order', {
        p_stripe_payment_intent_id: paymentIntent.id,
      })

      if (releaseError) {
        console.error('release_inventory_and_fail_order (from canceled event) failed:', releaseError)
        return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
      }
    }

    return NextResponse.json({ received: true })
  }

  return NextResponse.json({ received: true })
}

// Only called when capture() threw and the outcome is unknown. Acts only
// on a definitive 'succeeded' or 'canceled'; anything else (including a
// failed retrieve) is logged for manual reconciliation and left alone,
// since guessing either way risks capturing without inventory or the
// reverse.
async function reconcileAmbiguousCapture(
  stripe: ReturnType<typeof getStripeClient>,
  supabase: ReturnType<typeof createServiceRoleClient>,
  paymentIntentId: string
): Promise<void> {
  let authoritativeStatus: string
  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
    authoritativeStatus = paymentIntent.status
  } catch (retrieveError) {
    console.error(
      `Could not retrieve authoritative state for PaymentIntent ${paymentIntentId} after a capture error — manual reconciliation required. Order remains Pending, inventory remains claimed, no action taken:`,
      retrieveError
    )
    return
  }

  if (authoritativeStatus === 'succeeded') {
    const { error: confirmError } = await supabase.rpc('confirm_order_paid', {
      p_stripe_payment_intent_id: paymentIntentId,
    })
    if (confirmError) {
      console.error(
        `confirm_order_paid failed for PaymentIntent ${paymentIntentId} after reconciling a confirmed capture success:`,
        confirmError
      )
    }
    return
  }

  if (authoritativeStatus === 'canceled') {
    const { error: releaseError } = await supabase.rpc('release_inventory_and_fail_order', {
      p_stripe_payment_intent_id: paymentIntentId,
    })
    if (releaseError) {
      console.error(
        `release_inventory_and_fail_order failed for PaymentIntent ${paymentIntentId} after reconciling a confirmed capture failure — manual intervention required:`,
        releaseError
      )
    }
    return
  }

  console.error(
    `Ambiguous PaymentIntent state after a capture error: ${paymentIntentId} is "${authoritativeStatus}" — not a definitive success or failure. Manual reconciliation required. Order remains Pending, inventory remains claimed, no action taken.`
  )
}

// The claim RPC returned 'not_pending': the order is past Pending but not
// Paid (Payment Failed, Shipped or Completed). The live PaymentIntent
// decides what to do. 'requires_capture' means money is held for an order
// that will never capture it: a successful retry after a decline already
// failed the order (Shipped/Completed imply a captured, 'succeeded'
// PaymentIntent). Cancel is best-effort and logged; if it fails, Stripe
// still releases the hold when the authorization expires. Any other state
// (a duplicate delivery after capture or cancel) needs nothing.
async function releaseHoldOnFailedOrder(
  stripe: ReturnType<typeof getStripeClient>,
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

  try {
    await stripe.paymentIntents.cancel(
      paymentIntentId,
      {},
      { idempotencyKey: `cancel_failed_order_${paymentIntentId}` }
    )
  } catch (cancelError) {
    console.error(
      `Cancel failed for PaymentIntent ${paymentIntentId}, authorized after its order was already Payment Failed (decline then retry) — the hold stays until it expires:`,
      cancelError
    )
  }
}
