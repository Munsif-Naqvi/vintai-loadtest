import { getBearerContext } from '@/lib/supabase/bearer'
import {
  deselectListingCore,
  selectListingCore,
  SELECT_REFUSED_MESSAGE,
} from '@/features/live-sessions/server/upcoming-selection-core'
import { errorFromMessage, mobileJson, readId, type ErrorTable } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #16 Add (POST) or remove (DELETE) a listing from the session's upcoming
// listings, through the core: the table write under RLS, then the
// session's live room. Mobile never writes live_session_selected_listings
// directly, or viewers' upcoming lists would not update.
const ERRORS: ErrorTable = [
  // Not yours, not Published/OutOfStock, or already selected: one message.
  [SELECT_REFUSED_MESSAGE, 'conflict'],
]

type Params = { params: Promise<{ sessionId: string; listingId: string }> }

async function read(request: Request, { params }: Params) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return { ok: false as const, response: auth.response }
  const session = await readId(params, 'sessionId')
  if (!session.ok) return session
  const listing = await readId(params, 'listingId')
  if (!listing.ok) return listing
  return { ok: true as const, ctx: auth.ctx, sessionId: session.id, listingId: listing.id }
}

export async function POST(request: Request, context: Params) {
  const input = await read(request, context)
  if (!input.ok) return input.response

  const result = await selectListingCore(input.ctx, input.sessionId, input.listingId)
  if (!result.success) return errorFromMessage(result.error, ERRORS, 'internal')

  return mobileJson({ selected: true }, 201)
}

// Removing a listing that isn't selected is a 200 too: nothing to remove.
export async function DELETE(request: Request, context: Params) {
  const input = await read(request, context)
  if (!input.ok) return input.response

  const result = await deselectListingCore(input.ctx, input.sessionId, input.listingId)
  if (!result.success) return errorFromMessage(result.error, ERRORS, 'internal')

  return mobileJson({ selected: false })
}
