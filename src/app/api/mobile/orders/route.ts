import { z } from 'zod'
import { getBearerContext } from '@/lib/supabase/bearer'
import { initiatePurchaseCore } from '@/features/orders/server/initiate-purchase-core'
import { errorFromMessage, mobileError, mobileJson, PROFILE_ERRORS, readJsonObject, type ErrorTable } from '@/lib/api/mobile-route'
import type { ShippingInput } from '@/features/orders/types'

export const runtime = 'nodejs'

// #13 Buy Now. The core takes price/title/stock from the database, creates
// the manual-capture GBP PaymentIntent and the Pending order; nothing is
// reserved (the Stripe webhook claims inventory). The client secret goes
// only to the buyer who created the order, and is never logged.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  ['This listing is not available for purchase.', 'conflict'],
  ['Not enough stock available for this quantity.', 'conflict'],
  ['Could not start payment. Please try again.', 'upstream'],
  ['Could not start your order. Please try again.', 'internal'],
]

// Shape only; the quantity rule and the full shipping schema (including
// country-aware phone checks) are the core's.
const bodySchema = z.object({
  listingId: z.uuid({ error: 'Invalid listingId.' }),
  quantity: z.number({ error: 'Quantity must be a positive whole number.' }),
  shipping: z.record(z.string(), z.unknown(), { error: 'Invalid shipping information.' }),
})

export async function POST(request: Request) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const body = await readJsonObject(request)
  if (!body.ok) return body.response

  const parsed = bodySchema.safeParse(body.body)
  if (!parsed.success) {
    return mobileError('invalid', parsed.error.issues[0]?.message ?? 'Invalid request.')
  }

  const result = await initiatePurchaseCore(auth.ctx, {
    listingId: parsed.data.listingId,
    quantity: parsed.data.quantity,
    shipping: parsed.data.shipping as unknown as ShippingInput,
  })

  // Unlisted failures are the quantity and shipping validation messages.
  if (!result.success) return errorFromMessage(result.error, ERRORS, 'invalid')

  return mobileJson(
    { orderId: result.orderId, clientSecret: result.clientSecret, addressRecognized: result.addressRecognized },
    201
  )
}
