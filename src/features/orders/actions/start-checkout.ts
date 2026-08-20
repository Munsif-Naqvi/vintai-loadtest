'use server'

import { redirect } from 'next/navigation'
import { initiatePurchase } from './initiate-purchase'
import type { InitiatePurchaseResult, ShippingInput } from '../types'

// Thin wrapper, not a change to initiatePurchase itself. Exists so the
// Buy Now form can call one action that both starts the purchase AND
// navigates to checkout on success — while still letting the caller
// render initiatePurchase's own error message inline on failure, without
// ever redirecting to a checkout page for an order that doesn't exist.
//
// Deliberately NOT called from the checkout page itself: initiatePurchase
// has real side effects (a Stripe PaymentIntent, a Pending order row) —
// calling it on every checkout page load/refresh would create a fresh
// duplicate order each time. It must only ever run once, from this
// explicit action.
export async function startCheckout(
  listingId: string,
  quantity: number,
  shipping: ShippingInput
): Promise<InitiatePurchaseResult> {
  const result = await initiatePurchase(listingId, quantity, shipping)

  if (!result.success) {
    return result
  }

  // redirect() throws internally (Next.js control flow) — this is
  // intentional and must not be caught. Matches the same pattern already
  // used in signIn() (features/auth/actions/sign-in.ts).
  redirect(`/checkout/${result.orderId}`)
}