'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { ShipOrderResult, ShippedOrderOutcome } from '../types'

// fulfill_order() (SECURITY DEFINER) is the real ownership check; the
// role check here is a fast fail. Bound with orderId via .bind() at the
// call site.
export async function shipOrder(
  orderId: string,
  _previousState: ShipOrderResult | null,
  _formData: FormData
): Promise<ShipOrderResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to ship an order.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can ship orders.' }
  }

  const { data, error } = await supabase.rpc('ship_order', { p_order_id: orderId })

  if (error) {
    return { success: false, error: 'This order could not be fulfilled.' }
  }

  const outcome = (Array.isArray(data) ? data[0]?.outcome : undefined) as
    | ShippedOrderOutcome
    | undefined

  if (!outcome || outcome === 'not_found') {
    // Generic: never confirms whether the order exists.
    return {
      success: false,
      error: 'This order does not exist, or does not belong to one of your listings.',
    }
  }

  if (outcome === 'not_paid') {
    return {
      success: false,
      error: 'Only orders that are currently Paid can be marked Fulfilled.',
    }
  }

  revalidatePath('/supplier/orders')

  return { success: true, outcome }
}