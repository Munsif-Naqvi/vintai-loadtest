import { z } from 'zod'
import { getBearerContext } from '@/lib/supabase/bearer'
import { presentListingCore, PRESENT_REFUSED_MESSAGE } from '@/features/presentations/server/present-listing-core'
import { errorFromMessage, mobileError, mobileJson, PROFILE_ERRORS, readId, readJsonObject, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #15 Present (switch to) a listing through the core: present_listing(),
// then the cached pages and the session's live room. Mobile never calls
// the RPC directly, or viewers would not see the switch.
const ERRORS: ErrorTable = [
  ...PROFILE_ERRORS,
  // Not owned, not Live, past the deadline or not presentable: one message.
  [PRESENT_REFUSED_MESSAGE, 'conflict'],
]

const listingIdSchema = z.uuid()

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const body = await readJsonObject(request)
  if (!body.ok) return body.response

  const listingId = body.body.listingId
  if (typeof listingId !== 'string' || !listingIdSchema.safeParse(listingId).success) {
    return mobileError('invalid', 'listingId must be a listing id.')
  }

  const result = await presentListingCore(auth.ctx, id.id, listingId)

  if (!result.success) return errorFromMessage(result.error, ERRORS, 'internal')

  return mobileJson({ presentationId: result.presentationId })
}
