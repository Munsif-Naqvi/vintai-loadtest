import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { STRIPE_CURRENCY, toStripeAmount } from '@/lib/currency'
import type { OrderStatus } from '../types'

// Shared payment resumption for the web checkout page
// (app/checkout/[orderId]/page.tsx) and the planned mobile route
// (GET /api/mobile/orders/:id/payment). The caller authenticates first and
// passes a client acting as that user plus the validated user.
//
// Buyer-only, on purpose. RLS lets a listing's supplier read its orders
// (orders_select_supplier), so the order is loaded with an explicit
// buyer_id filter, never through RLS alone: a supplier, or any other
// user, gets not_found and never a client secret.
//
// A client secret is returned only for the order's own buyer, only while
// the order is Pending, only when the PaymentIntent matches the order
// (buyer, listing, amount, GBP, manual capture), only in a state the buyer
// can still pay from, and only if no payment attempt on it has failed. A
// failed checkout is terminal: the buyer starts a new one (new order, new
// PaymentIntent). Callers must send it with no-store and never log it;
// this module never logs it either.

// The allowlisted payment fields, as the mobile contract returns them.
export interface ResumablePayment {
  orderStatus: OrderStatus
  resumable: boolean
  // True when this PaymentIntent already had a payment attempt that failed
  // (e.g. a declined card) while the order is still Pending, because the
  // payment_failed webhook hasn't been processed yet. Not part of the
  // mobile contract; the web page uses it to show the failure right away.
  paymentAttemptFailed?: boolean
  // Only when resumable.
  clientSecret?: string
  // Pence, as Stripe holds it.
  amount: number
  currency: string
}

// What the web checkout page shows next to the payment form.
export interface CheckoutOrderSummary {
  orderId: string
  listingTitle: string
  quantity: number
  unitPrice: number
  totalPrice: number
}

export type ResumablePaymentResult =
  | { ok: true; payment: ResumablePayment; summary: CheckoutOrderSummary }
  // not_found: missing, someone else's, not a reseller, or a PaymentIntent
  // that doesn't match its order. unavailable: Stripe couldn't be reached.
  | { ok: false; reason: 'not_found' | 'unavailable' }

// The buyer can still confirm a payment from these states. requires_capture
// and processing are already authorized or in flight (the webhook decides
// the outcome); succeeded and canceled are final.
const RESUMABLE_STATES: ReadonlySet<Stripe.PaymentIntent.Status> = new Set([
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
])

// requires_payment_method is both "never attempted" and "the last attempt
// failed": a declined PaymentIntent returns to it. Stripe documents
// latest_charge as null until confirmation is attempted, and it isn't
// cleared afterwards, so a charge means an attempt happened (and, in a
// resumable state, didn't succeed). last_payment_error covers failures
// that create no charge (e.g. failed authentication); Stripe clears it if
// the PaymentIntent is updated, which this app never does. Either one
// means this PaymentIntent is finished for this order.
function hasFailedPaymentAttempt(paymentIntent: Stripe.PaymentIntent): boolean {
  return paymentIntent.latest_charge != null || paymentIntent.last_payment_error != null
}

interface BuyerOrder {
  id: string
  status: OrderStatus
  listing_id: string
  quantity: number
  unit_price: number
  total_price: number
  listing_title: string
  stripe_payment_intent_id: string
}

export async function getResumablePayment(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  orderId: string
): Promise<ResumablePaymentResult> {
  const { supabase, user } = ctx

  const profile = await getProfileById(supabase, user.id)

  // Only resellers buy; anyone else is told there is nothing here.
  if (!profile || profile.role !== 'reseller') {
    return { ok: false, reason: 'not_found' }
  }

  const { data: order, error } = await supabase
    .from('orders')
    .select('id, status, listing_id, quantity, unit_price, total_price, listing_title, stripe_payment_intent_id')
    .eq('id', orderId)
    .eq('buyer_id', user.id)
    .maybeSingle<BuyerOrder>()

  if (error || !order) {
    return { ok: false, reason: 'not_found' }
  }

  const summary: CheckoutOrderSummary = {
    orderId: order.id,
    listingTitle: order.listing_title,
    quantity: order.quantity,
    unitPrice: order.unit_price,
    totalPrice: order.total_price,
  }
  const amount = toStripeAmount(order.total_price)

  // Resolved or failed: report the status, never a secret, and don't
  // touch Stripe.
  if (order.status !== 'Pending') {
    return {
      ok: true,
      payment: { orderStatus: order.status, resumable: false, amount, currency: STRIPE_CURRENCY },
      summary,
    }
  }

  let paymentIntent: Stripe.PaymentIntent
  try {
    paymentIntent = await getStripeClient().paymentIntents.retrieve(order.stripe_payment_intent_id)
  } catch {
    // The Stripe error is deliberately not logged: only the order id.
    console.error(`Could not retrieve the PaymentIntent for order ${order.id}.`)
    return { ok: false, reason: 'unavailable' }
  }

  const matchesOrder =
    paymentIntent.metadata?.buyerId === user.id &&
    paymentIntent.metadata?.listingId === order.listing_id &&
    paymentIntent.amount === amount &&
    paymentIntent.currency === STRIPE_CURRENCY &&
    paymentIntent.capture_method === 'manual'

  if (!matchesOrder) {
    console.error(`Payment resume refused for order ${order.id}: the PaymentIntent does not match the order.`)
    return { ok: false, reason: 'not_found' }
  }

  if (!RESUMABLE_STATES.has(paymentIntent.status)) {
    // Authorized, in flight, or final: the webhook settles the order.
    return {
      ok: true,
      payment: { orderStatus: order.status, resumable: false, amount, currency: STRIPE_CURRENCY },
      summary,
    }
  }

  if (hasFailedPaymentAttempt(paymentIntent)) {
    // Declined or otherwise failed: never resumed, even before the
    // payment_failed webhook marks the order Payment Failed.
    return {
      ok: true,
      payment: {
        orderStatus: order.status,
        resumable: false,
        paymentAttemptFailed: true,
        amount,
        currency: STRIPE_CURRENCY,
      },
      summary,
    }
  }

  if (!paymentIntent.client_secret) {
    // Unexpected for a payable PaymentIntent.
    console.error(`PaymentIntent for order ${order.id} has no client secret.`)
    return { ok: false, reason: 'unavailable' }
  }

  return {
    ok: true,
    payment: {
      orderStatus: order.status,
      resumable: true,
      clientSecret: paymentIntent.client_secret,
      amount,
      currency: STRIPE_CURRENCY,
    },
    summary,
  }
}
