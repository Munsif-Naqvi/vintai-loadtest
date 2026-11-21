import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { STRIPE_CURRENCY, toStripeAmount } from '@/lib/currency'
import type { OrderStatus } from '../types'

// Payment resumption shared by the web checkout and the mobile route.
// Callers authenticate first and pass a user-scoped client.
//
// Buyer-only: RLS also lets the listing's supplier read the order, so it's
// loaded with an explicit buyer_id filter. A client secret is returned only
// to the buyer, while Pending, when the PaymentIntent matches the order
// (buyer, listing, amount, GBP, manual capture), is still payable, and has
// no failed attempt (a failed checkout is terminal). Send it no-store and
// never log it.

export interface ResumablePayment {
  orderStatus: OrderStatus
  resumable: boolean
  // A failed attempt before the payment_failed webhook has run (web only).
  paymentAttemptFailed?: boolean
  // Only when resumable.
  clientSecret?: string
  // Pence.
  amount: number
  currency: string
}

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

// Still payable by the buyer. requires_capture/processing are already
// authorized or in flight; succeeded/canceled are final.
const RESUMABLE_STATES: ReadonlySet<Stripe.PaymentIntent.Status> = new Set([
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
])

// requires_payment_method means both "never tried" and "last try failed".
// latest_charge stays set once an attempt happened, and last_payment_error
// covers failures with no charge; either means this PaymentIntent is done.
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

  // Not Pending: report the status; never a secret, no Stripe call.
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
    // Don't log the Stripe error, only the order id.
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
    // Failed attempt: never resumed, even before the webhook fails the order.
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
