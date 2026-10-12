'use server'

import { redirect } from 'next/navigation'
import { initiatePurchase } from './initiate-purchase'
import type { InitiatePurchaseResult, ShippingInput } from '../types'

// Starts the purchase and redirects to checkout on success; returns the
// error inline otherwise. Never called from the checkout page:
// initiatePurchase creates a PaymentIntent and an order, so it must run
// exactly once.
export async function startCheckout(
  listingId: string,
  quantity: number,
  shipping: ShippingInput
): Promise<InitiatePurchaseResult> {
  const result = await initiatePurchase(listingId, quantity, shipping)

  if (!result.success) {
    return result
  }

  // redirect() throws by design; don't catch it.
  redirect(`/checkout/${result.orderId}`)
}