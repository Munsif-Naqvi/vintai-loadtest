import type { SupabaseClient } from '@supabase/supabase-js'
import { getLiveInput } from '@/lib/cloudflare/stream'

// 'ready' carries the WHEP URL: HLS doesn't work for WHIP-ingested
// inputs on this account (manifest returns 204 indefinitely).
export type LivePlaybackInfo =
  | { status: 'not_found' }
  | { status: 'ended' }
  | { status: 'no_stream_id' }
  | { status: 'cloudflare_error' }
  | { status: 'ready'; webRtcPlaybackUrl: string }

interface LoadedSession {
  status: string
  cloudflare_stream_id: string | null
}

// Explicit supplier_id check: public RLS alone would match any Live session.
export async function getLivePlaybackInfo(
  supabase: SupabaseClient,
  sessionId: string,
  supplierId: string
): Promise<LivePlaybackInfo> {
  const { data, error } = await supabase
    .from('live_sessions')
    .select('status, cloudflare_stream_id')
    .eq('id', sessionId)
    .eq('supplier_id', supplierId)
    .single<LoadedSession>()

  if (error || !data) {
    return { status: 'not_found' }
  }

  if (data.status !== 'Live') {
    return { status: 'ended' }
  }

  if (!data.cloudflare_stream_id) {
    // Missing id, or a legacy session that never got one.
    return { status: 'no_stream_id' }
  }

  // Real Cloudflare call: confirms the input still exists and supplies
  // the WHEP URL.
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