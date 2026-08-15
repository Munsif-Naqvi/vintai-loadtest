import type { SupabaseClient } from '@supabase/supabase-js'
import { getLiveInput } from '@/lib/cloudflare/stream'
import type { LivePlaybackInfo } from './get-live-playback-info'

// Sibling of getLivePlaybackInfo (Milestone D): that function is
// deliberately ownership-scoped (.eq('supplier_id', ...)) for the
// supplier's own Present page. Viewers/resellers are not the session
// owner, so that function cannot be reused as-is for a viewer-facing
// page — this is the public counterpart, relying on the existing
// live_sessions_select_public RLS policy (status in Scheduled/Live) for
// visibility instead of an ownership check. No new RLS policy, no schema
// change: this only reads a row that was already publicly selectable.
//
// The resolved WHEP playback URL is not a sensitive credential the way
// RTMPS/WHIP ingest credentials are — it is inherently meant to be
// viewable by anyone watching the stream, the same way the video itself
// is public. Exposing it to any caller (not just the owning supplier) is
// consistent with that, not a security regression.
export async function getPublicLivePlaybackInfo(
  supabase: SupabaseClient,
  sessionId: string
): Promise<LivePlaybackInfo> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('status, cloudflare_stream_id')
    .eq('id', sessionId)
    .single<{ status: string; cloudflare_stream_id: string | null }>()

  if (error || !data) {
    return { status: 'not_found' }
  }

  if (data.status !== 'Live') {
    return { status: 'ended' }
  }

  if (!data.cloudflare_stream_id) {
    return { status: 'no_stream_id' }
  }

  let webRtcPlaybackUrl: string
  try {
    const liveInput = await getLiveInput(data.cloudflare_stream_id)
    webRtcPlaybackUrl = liveInput.ingest.webRtcPlaybackUrl
  } catch {
    return { status: 'cloudflare_error' }
  }

  if (!webRtcPlaybackUrl) {
    return { status: 'cloudflare_error' }
  }

  return { status: 'ready', webRtcPlaybackUrl }
}