import type { SupabaseClient } from '@supabase/supabase-js'
import { getLiveInput } from '@/lib/cloudflare/stream'
import type { LivePlaybackInfo } from './get-live-playback-info'

// Public counterpart to getLivePlaybackInfo (which is owner-scoped),
// relying on live_sessions_select_public RLS. The WHEP URL isn't a
// secret: it's meant to be viewable by anyone watching.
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