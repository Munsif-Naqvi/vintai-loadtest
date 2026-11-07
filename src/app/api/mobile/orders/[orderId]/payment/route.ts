import { getBearerContext } from '@/lib/supabase/bearer'
import { getResumablePayment } from '@/features/orders/server/get-resumable-payment'
import { mobileError, mobileJson, readId } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #14 Checkout resume. The same buyer-only core the web checkout page
// uses: an explicit buyer_id filter (RLS also lets the listing's supplier
// read the order), a PaymentIntent that must match the order, and a
// client secret only for a payable state. Only the allowlisted payment
// fields are returned (no order summary), with no-store; never logged.
export async function GET(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'orderId')
  if (!id.ok) return id.response

  const result = await getResumablePayment(auth.ctx, id.id)

  if (!result.ok) {
    return result.reason === 'not_found'
      ? mobileError('not_found', 'This order does not exist.')
      : mobileError('upstream', 'Payment details could not be retrieved right now. Please try again.')
  }

  const { payment } = result

  return mobileJson({
    orderStatus: payment.orderStatus,
    resumable: payment.resumable,
    ...(payment.resumable && payment.clientSecret ? { clientSecret: payment.clientSecret } : {}),
    amount: payment.amount,
    currency: payment.currency,
  })
}
