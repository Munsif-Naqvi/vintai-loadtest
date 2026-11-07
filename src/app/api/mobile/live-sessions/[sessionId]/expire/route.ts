import { getBearerContext } from '@/lib/supabase/bearer'
import { expireLiveSessionCore } from '@/features/live-sessions/server/expire-live-session-core'
import { mobileJson, readId } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #8 Apply an overdue expiry now. As on the web, any signed-in user may
// ask: expire_overdue_live_sessions() only expires a Live session already
// past a deadline by the database clock. On expiry the core notifies
// viewers and cleans up Cloudflare.
export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await getBearerContext(request)
  if (!auth.ok) return auth.response

  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const result = await expireLiveSessionCore({ supabase: auth.ctx.supabase }, id.id)

  return mobileJson({ expired: result.expired })
}
