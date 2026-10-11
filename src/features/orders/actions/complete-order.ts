'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import type { CompleteOrderResult, CompleteOrderOutcome } from '../types'

// complete_order() (SECURITY DEFINER) is the real ownership check; the
// role check here is a fast fail. Bound with orderId via .bind() at the
// call site.
export async function completeOrder(
  orderId: string,
  _previousState: CompleteOrderResult | null,
  _formData: FormData
): Promise<CompleteOrderResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to complete an order.' }
  }

  const profile = await getProfileById(supabase, user.id)

  if (!profile) {
    return { success: false, error: 'No business profile found for this account.' }
  }

  if (profile.role !== 'reseller') {
    return { success: false, error: 'Only resellers can mark an order as received.' }
  }

  const { data, error } = await supabase.rpc('complete_order', { p_order_id: orderId })

  if (error) {
    return { success: false, error: 'This order could not be marked as received.' }
  }

  const outcome = (Array.isArray(data) ? data[0]?.outcome : undefined) as
    | CompleteOrderOutcome
    | undefined

  if (!outcome || outcome === 'not_found') {
    return {
      success: false,
      error: 'This order does not exist, or does not belong to you.',
    }
  }

  if (outcome === 'not_shipped') {
    return {
      success: false,
      error: 'Only orders that are currently Shipped can be marked as received.',
    }
  }

  revalidatePath('/reseller/orders')

  return { success: true, outcome }
}