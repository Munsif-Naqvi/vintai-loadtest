import { getPublicLivePlaybackInfo } from '@/features/live-sessions/queries/get-public-live-playback-info'
import { createAnonClient, mobileJson, readId } from '@/lib/api/mobile-route'

export const runtime = 'nodejs'

// #9 WHEP playback URL. Public, like the web watch page
// (app/live/[sessionId]/watch): no token needed, and none is used — an
// anon client reads the session under live_sessions_select_public. The
// WHEP URL is meant to be viewable by anyone watching; the Cloudflare
// token stays server-side.
//
// The body is the web's LivePlaybackInfo; the HTTP status says the same
// thing for clients that branch on it.
const STATUS = {
  ready: 200,
  not_found: 404,
  ended: 409,
  no_stream_id: 409,
  cloudflare_error: 502,
} as const

export async function GET(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const id = await readId(params, 'sessionId')
  if (!id.ok) return id.response

  const info = await getPublicLivePlaybackInfo(createAnonClient(), id.id)

  if (info.status === 'ready') {
    return mobileJson({ status: 'ready', webRtcPlaybackUrl: info.webRtcPlaybackUrl })
  }

  return mobileJson({ status: info.status }, STATUS[info.status])
}
