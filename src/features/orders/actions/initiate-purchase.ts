'use server'

import { createClient } from '@/lib/supabase/server'
import { initiatePurchaseCore } from '../server/initiate-purchase-core'
import type { InitiatePurchaseResult, ShippingInput } from '../types'

// Starts a Buy Now purchase. Cookie auth only; validation, pricing, the
// manual-capture PaymentIntent and the Pending order live in
// initiatePurchaseCore(), shared with the mobile route. Payment
// confirmation and the inventory claim happen later in the Stripe webhook.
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

  return initiatePurchaseCore({ supabase, user }, { listingId, quantity, shipping })
}
