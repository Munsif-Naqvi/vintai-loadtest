'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { shippingSchema } from '../validation/shipping'
import type { InitiatePurchaseResult, ShippingInput } from '../types'

// Currency is assumed USD — no currency field exists anywhere on
// listings/orders in the current schema, and nothing in this milestone's
// spec calls for adding one. Flagged as an assumption, not silently
// hardcoded without mention.
const CURRENCY = 'usd'

// Starts a Buy Now purchase: resolves authoritative price/title/stock
// from the database (never from the client), creates a Stripe
// PaymentIntent for that authoritative amount, and records a 'Pending'
// order row. The actual payment confirmation and inventory claim happen
// later, in the Stripe webhook handler — this action's job is only to
// get a valid PaymentIntent + Pending order into existence; it never
// itself decides whether the purchase succeeds.
export async function initiatePurchase(
  listingId: string,
  quantity: number,
  shipping: ShippingInput
): Promise<InitiatePurchaseResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to make a purchase.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'reseller') {
    return { success: false, error: 'Only resellers can make purchases.' }
  }

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { success: false, error: 'Quantity must be a positive whole number.' }
  }

  const parsedShipping = shippingSchema.safeParse(shipping)

  if (!parsedShipping.success) {
    return {
      success: false,
      error: parsedShipping.error.issues[0]?.message ?? 'Invalid shipping information.',
    }
  }

  // Authoritative listing data — the ONLY source of price/title/stock
  // this function ever uses. Reused unmodified from the existing public
  // listing query; already scoped to Published listings only.
  const listing = await getPublishedListingById(supabase, listingId)

  if (!listing) {
    return { success: false, error: 'This listing is not available for purchase.' }
  }

  // Preliminary, non-authoritative check — purely a fast-fail UX nicety
  // so a buyer isn't sent to a payment form for stock that's obviously
  // already gone. This is NOT the actual inventory enforcement and does
  // not reserve or lock anything: the real, authoritative claim happens
  // atomically inside claim_inventory_for_payment_intent at webhook time,
  // which is the only place a read-then-write race could matter.
  if (listing.available_quantity < quantity) {
    return { success: false, error: 'Not enough stock available for this quantity.' }
  }

  const unitPrice = listing.price
  const totalPrice = Math.round(unitPrice * quantity * 100) / 100

  const stripe = getStripeClient()

  let paymentIntent
  try {
    paymentIntent = await stripe.paymentIntents.create(
      {
        amount: Math.round(totalPrice * 100),
        currency: CURRENCY,
        // Manual capture is the core of the corrected flow this
        // milestone requires: this call only places an authorization
        // hold, it does not charge the buyer. The actual charge
        // (capture) happens later, server-side, in the webhook handler,
        // and only after the atomic inventory claim has succeeded —
        // see claim_inventory_for_payment_intent(), confirm_order_paid(),
        // and the webhook route for the full sequence. A lost inventory
        // race results in this PaymentIntent being cancelled, never
        // captured — the buyer is never actually charged for inventory
        // they didn't get.
        capture_method: 'manual',
        metadata: {
          listingId,
          buyerId: user.id,
          quantity: String(quantity),
        },
      },
      // Best-effort protection against this specific call being
      // duplicated within this function's own execution (e.g. a future
      // internal retry-on-transient-error). This does not, on its own,
      // protect against the browser independently invoking this action
      // twice for what a user considers "the same click" — that would
      // need a client-supplied idempotency key threaded through a
      // checkout UI, which is out of scope here (no checkout UI is being
      // built in this milestone). What IS fully covered regardless: a
      // given PaymentIntent, once created, can never be processed twice
      // by the webhook handler — see claim_inventory_for_payment_intent
      // and confirm_order_paid.
      { idempotencyKey: crypto.randomUUID() }
    )
  } catch {
    return { success: false, error: 'Could not start payment. Please try again.' }
  }

  // orders has no INSERT policy for any client role — by design (see
  // orders_rls.sql's own comment: orders are created by the backend via
  // the service role, never directly by a client). Every read above used
  // the normal authenticated client and real RLS; only this specific
  // write uses the service-role client, and only after this function's
  // own explicit checks above have already run.
  const serviceClient = createServiceRoleClient()

  const { data: order, error: insertError } = await serviceClient
    .from('orders')
    .insert({
      listing_id: listingId,
      buyer_id: user.id,
      quantity,
      unit_price: unitPrice,
      total_price: totalPrice,
      listing_title: listing.title,
      status: 'Pending',
      stripe_payment_intent_id: paymentIntent.id,
      // Shipping snapshot — taken here, at purchase time, from the
      // validated input above, never re-derived from the buyer's
      // profile later. If the buyer's saved info changes afterward,
      // this order's shipping data is unaffected — there is no saved
      // "profile shipping info" this ever reads from or links back to;
      // it only ever exists on the order itself.
      recipient_name: parsedShipping.data.recipientName,
      phone: parsedShipping.data.phone,
      address: parsedShipping.data.address,
      city: parsedShipping.data.city,
      state: parsedShipping.data.state,
      postal_code: parsedShipping.data.postalCode,
      country: parsedShipping.data.country,
    })
    .select('id')
    .single()

  if (insertError || !order) {
    // The PaymentIntent now exists with no corresponding order. It has
    // not been confirmed/charged yet, so cancelling it (rather than
    // refunding, which is only for an already-succeeded charge) is safe
    // and prevents an orphaned, uncompletable payment from lingering.
    // Best-effort: if this also fails, the PaymentIntent will simply
    // never be confirmed by anyone and expires on Stripe's side
    // naturally.
    try {
      await stripe.paymentIntents.cancel(paymentIntent.id)
    } catch {
      // Deliberately swallowed — see comment above.
    }
    return { success: false, error: 'Could not start your order. Please try again.' }
  }

  return {
    success: true,
    clientSecret: paymentIntent.client_secret as string,
    orderId: order.id,
  }
}