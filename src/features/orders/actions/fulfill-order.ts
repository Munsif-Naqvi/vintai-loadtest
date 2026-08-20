'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { FulfillOrderResult, FulfillOrderOutcome } from '../types'

// The actual authorization/ownership enforcement is entirely inside
// fulfill_order() (SECURITY DEFINER, checking auth.uid() against
// listings.supplier_id) — this action's own role-check is a fast-fail
// UX nicety, not the security boundary, same relationship every other
// action in this project has with its underlying RPC.
//
// Bound with the target orderId via .bind(null, orderId) at the call
// site, matching endLiveSession's own convention exactly.
export async function fulfillOrder(
  orderId: string,
  _previousState: FulfillOrderResult | null,
  _formData: FormData
): Promise<FulfillOrderResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to fulfill an order.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'supplier') {
    return { success: false, error: 'Only suppliers can fulfill orders.' }
  }

  const { data, error } = await supabase.rpc('fulfill_order', { p_order_id: orderId })

  if (error) {
    return { success: false, error: 'This order could not be fulfilled.' }
  }

  const outcome = (Array.isArray(data) ? data[0]?.outcome : undefined) as
    | FulfillOrderOutcome
    | undefined

  if (!outcome || outcome === 'not_found') {
    // Deliberately generic — matches the RPC's own refusal to confirm
    // whether the order exists at all to an unauthorized caller.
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