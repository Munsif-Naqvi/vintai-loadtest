import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { shippingSchema } from '../validation/shipping'
import { recognizeAddress } from '@/lib/google/geocoding'
import { getCountryName } from '@/data/countries'
import { STRIPE_CURRENCY, toStripeAmount } from '@/lib/currency'
import type { InitiatePurchaseResult, ShippingInput } from '../types'

// Shared Buy Now order creation for the web Server Action
// (actions/initiate-purchase.ts) and the planned mobile route. The caller
// authenticates first and passes a client acting as that user (cookie or
// Bearer) plus the validated user.
//
// Takes price/title/stock from the database (never the client), creates
// a manual-capture Stripe PaymentIntent for that amount in GBP and records
// a Pending order. Nothing is reserved here: payment confirmation and the
// atomic inventory claim happen later in the Stripe webhook
// (claim_inventory_for_payment_intent), which is what keeps concurrent
// buyers from overselling.
export async function initiatePurchaseCore(
  ctx: { supabase: SupabaseClient; user: { id: string } },
  input: { listingId: string; quantity: number; shipping: ShippingInput }
): Promise<InitiatePurchaseResult> {
  const { supabase, user } = ctx
  const { listingId, quantity, shipping } = input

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

  // Google address recognition is informational only, never a gate:
  // Google not knowing an address doesn't make it wrong. Zod validation
  // above is the only hard check. The result is stored for the supplier.
  const addressRecognition = await recognizeAddress({
    address: parsedShipping.data.addressLine1,
    addressLine2: parsedShipping.data.addressLine2,
    city: parsedShipping.data.city,
    state: parsedShipping.data.state,
    postalCode: parsedShipping.data.postalCode,
    // Display name for Google's free-text match; the ISO code is used
    // separately for the component restriction.
    country: getCountryName(parsedShipping.data.country) ?? parsedShipping.data.country,
    countryCode: parsedShipping.data.country,
  })

  // Tri-state: 'unavailable' (not checked) must never be conflated with
  // 'not_recognized'. Never blocks the purchase.
  const addressRecognized =
    addressRecognition.status === 'recognized'
      ? true
      : addressRecognition.status === 'not_recognized'
        ? false
        : null

  // The only source of price/title/stock; Published listings only.
  const listing = await getPublishedListingById(supabase, listingId)

  if (!listing) {
    return { success: false, error: 'This listing is not available for purchase.' }
  }

  // Fast-fail UX check only; it reserves nothing. The real claim is
  // atomic in claim_inventory_for_payment_intent at webhook time.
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
        // Manual capture: this only places a hold. The webhook captures
        // after the atomic inventory claim succeeds; a lost race cancels
        // the PaymentIntent, so the buyer is never charged.
        capture_method: 'manual',
        metadata: {
          listingId,
          buyerId: user.id,
          quantity: String(quantity),
        },
      },
      // Guards against duplicate calls within this execution only. The
      // webhook side guarantees a PaymentIntent is never processed twice.
      { idempotencyKey: crypto.randomUUID() }
    )
  } catch {
    return { success: false, error: 'Could not start payment. Please try again.' }
  }

  // orders has no client INSERT policy; orders are created via the
  // service role, and only after the checks above.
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
      // Shipping snapshot taken at purchase time; later profile changes
      // never affect it.
      recipient_name: parsedShipping.data.recipientName,
      phone: parsedShipping.data.phone,
      address: parsedShipping.data.addressLine1,
      address_line_2: parsedShipping.data.addressLine2,
      city: parsedShipping.data.city,
      state: parsedShipping.data.state,
      postal_code: parsedShipping.data.postalCode,
      // ISO code, as validated.
      country: parsedShipping.data.country,
      // Informational only; never gates the insert.
      address_recognized: addressRecognized,
    })
    .select('id')
    .single()

  if (insertError || !order) {
    console.error('Order insert failed:', insertError)

    // Orphaned, unconfirmed PaymentIntent: cancel it (not refund).
    // Best-effort; if this fails it simply expires unconfirmed.
    try {
      await stripe.paymentIntents.cancel(paymentIntent.id)
    } catch {
      // Deliberately swallowed.
    }
    return { success: false, error: 'Could not start your order. Please try again.' }
  }

  return {
    success: true,
    clientSecret: paymentIntent.client_secret as string,
    orderId: order.id,
    // true: confirm; false: soft note, never an error; null: not checked,
    // say nothing.
    addressRecognized,
  }
}
