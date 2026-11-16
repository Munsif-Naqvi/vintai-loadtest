import type { SupabaseClient } from '@supabase/supabase-js'
import { getLiveInput } from '@/lib/cloudflare/stream'
import type { LivePlaybackInfo } from './get-live-playback-info'

// Viewer-facing playback info, relying on live_sessions_select_public RLS
// (no ownership check). The WHEP URL isn't a
// secret: it's meant to be viewable by anyone watching.
//
// The URL is read from live_sessions.webrtc_playback_url, saved when the
// session went live, so a page load makes no Cloudflare API call however
// many viewers join. Only sessions started before that column existed
// (NULL) still ask Cloudflare; they end within 60 minutes of starting.
export async function getPublicLivePlaybackInfo(
  supabase: SupabaseClient,
  sessionId: string
): Promise<LivePlaybackInfo> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('status, cloudflare_stream_id, webrtc_playback_url')
    .eq('id', sessionId)
    .single<{ status: string; cloudflare_stream_id: string | null; webrtc_playback_url: string | null }>()

  if (error || !data) {
    return { status: 'not_found' }
  }

  if (data.status !== 'Live') {
    return { status: 'ended' }
  }

  if (data.webrtc_playback_url) {
    return { status: 'ready', webRtcPlaybackUrl: data.webrtc_playback_url }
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
