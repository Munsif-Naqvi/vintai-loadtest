import { NextResponse, type NextRequest } from 'next/server'
import { getStripeClient } from '@/lib/stripe/client'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import type { InventoryClaimOutcome } from '@/features/orders/types'

// First Route Handler-based webhook in this project (compare
// auth/callback/route.ts, the only prior Route Handler, for a GET
// redirect-only case — this is a POST, and unlike that one, this
// endpoint has no authenticated Supabase user/session at all: Stripe
// calls this directly, server-to-server, which is exactly why
// claim_inventory_for_payment_intent, confirm_order_paid,
// release_inventory_and_fail_order, and mark_order_payment_failed are
// all SECURITY DEFINER functions callable only via the service-role
// client, not the normal per-request auth flow every other action in
// this project uses.
//
// Signature verification is mandatory and is what actually establishes
// trust here — without it, this endpoint would accept arbitrary POSTed
// JSON claiming to be a successful payment for any amount. Payment
// confirmation is based entirely on Stripe's own verified event data,
// never on anything else.
//
// F1 audit corrections (see accompanying migration + report for full
// detail):
//  - A lost inventory race now transitions the order to 'Payment Failed'
//    (inside the claim RPC itself), never deletes it — orders remain
//    auditable.
//  - The order is no longer marked 'Paid' until capture is POSITIVELY
//    confirmed. A capture() call throwing an error does not necessarily
//    mean the capture failed (network/timeout errors can occur after
//    Stripe has already processed the request) — this handler now
//    retrieves the PaymentIntent's authoritative state before taking any
//    destructive action, and takes no action at all if that state is
//    still ambiguous.
//  - payment_intent.canceled is now handled, covering an authorization
//    that expires or is otherwise cancelled without ever reaching a
//    successful inventory claim.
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
    } else {
      // 'not_found', 'already_paid', 'not_pending', or an unrecognized
      // value — none of these are ever expected on a fresh
      // amount_capturable_updated delivery for a real order, and none of
      // them were previously logged: the handler fell straight through
      // to the 200 response below, so a PaymentIntent could sit
      // authorized forever with literally nothing in the logs to explain
      // why. 'not_found' in particular means Stripe is telling us about
      // a PaymentIntent that has no matching orders row at all — the
      // money is authorized but there is no order to fulfil it against.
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

    const { error } = await supabase.rpc('mark_order_payment_failed', {
      p_stripe_payment_intent_id: paymentIntent.id,
    })

    if (error) {
      console.error('mark_order_payment_failed (from canceled event) failed:', error)
      return NextResponse.json({ error: 'Processing failed.' }, { status: 500 })
    }

    return NextResponse.json({ received: true })
  }

  return NextResponse.json({ received: true })
}

// Audit fix (Concern 2): called only when a capture() call itself threw
// an error and we genuinely don't know whether the charge went through.
// Retrieves the PaymentIntent's authoritative state from Stripe and acts
// ONLY on a definitive answer — 'succeeded' or 'canceled'. Any other
// status (including the retrieve() call itself failing) is treated as
// still ambiguous and is deliberately left alone: logged loudly for
// manual reconciliation, with no automatic inventory-affecting or
// order-status-changing action taken. Guessing in either direction here
// risks exactly the inconsistent states the audit calls out by name
// (Stripe captured + we released inventory, or the reverse).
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