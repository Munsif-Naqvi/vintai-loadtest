'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { shippingSchema } from '../validation/shipping'
import { recognizeAddress } from '@/lib/google/geocoding'
import { getCountryName } from '@/data/countries'
import { STRIPE_CURRENCY, toStripeAmount } from '@/lib/currency'
import type { InitiatePurchaseResult, ShippingInput } from '../types'
 
// GBP migration (2026-08-24): STRIPE_CURRENCY now comes from the
// centralized currency module rather than a local constant — this file
// no longer decides what currency VintAI charges in, it only uses
// whatever @/lib/currency defines. See that file's own comment for why
// this is deliberately not a multi-currency abstraction.
 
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
 
  // Address recognition layer (Google Geocoding) — purely informational,
  // never a gate. Design decision (2026-08-22, revised from the
  // original version of this integration): Google's own database not
  // having an address is not proof the address is wrong, and treating a
  // ZERO_RESULTS outcome as a hard block risked rejecting real buyers
  // with real, valid addresses. The ONLY hard gate on shipping data is
  // the Zod validation above. This call still runs, and its result is
  // still stored (see addressRecognized below) — it's useful
  // information for the supplier fulfilling the order, just never a
  // reason to stop a buyer from placing it.
  const addressRecognition = await recognizeAddress({
    address: parsedShipping.data.addressLine1,
    addressLine2: parsedShipping.data.addressLine2,
    city: parsedShipping.data.city,
    state: parsedShipping.data.state,
    postalCode: parsedShipping.data.postalCode,
    // parsedShipping.data.country holds the ISO code (the schema
    // validates it against COUNTRY_CODES) — resolved to a display name
    // for the free-text address string Google actually matches against,
    // while the code itself is used separately for the components
    // restriction. Falls back to the raw code in the (should be
    // unreachable, given schema validation already passed) case the
    // lookup somehow fails.
    country: getCountryName(parsedShipping.data.country) ?? parsedShipping.data.country,
    countryCode: parsedShipping.data.country,
  })
 
  // Tri-state, not a boolean — see the migration's comment for why
  // 'unavailable' (Google wasn't actually checked) must never be
  // conflated with a genuine 'not_recognized' (Google ran and found
  // nothing). Stored on the order (see the insert below), never used to
  // block this function's own success path.
  const addressRecognized =
    addressRecognition.status === 'recognized'
      ? true
      : addressRecognition.status === 'not_recognized'
        ? false
        : null
 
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
        amount: toStripeAmount(totalPrice),
        currency: STRIPE_CURRENCY,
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
      address: parsedShipping.data.addressLine1,
      address_line_2: parsedShipping.data.addressLine2,
      city: parsedShipping.data.city,
      state: parsedShipping.data.state,
      postal_code: parsedShipping.data.postalCode,
      // Stored as the ISO code, matching the schema's validated value —
      // consistent with how the checkout form presents country as a
      // constrained dropdown of codes, not free text.
      country: parsedShipping.data.country,
      // Informational only — see the migration's comment. Never gates
      // this insert or this function's success path.
      address_recognized: addressRecognized,
    })
    .select('id')
    .single()
 
  if (insertError || !order) {
    // Previously silent — this is exactly the gap that made a real bug
    // (a missing column from an unapplied migration) indistinguishable
    // from any other failure without direct DB inspection. Logged now so
    // the actual Postgres error is visible in server logs going forward.
    console.error('Order insert failed:', insertError)
 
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
    // Tri-state: true (show a positive confirmation), false (show a
    // soft, non-blocking note — never an error), or null (Google wasn't
    // actually checked — say nothing at all, since implying a check
    // happened when it didn't would be misleading either direction).
    addressRecognized,
  }
}
 
