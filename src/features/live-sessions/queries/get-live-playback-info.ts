import type { SupabaseClient } from '@supabase/supabase-js'
import { getLiveInput } from '@/lib/cloudflare/stream'

// 'ready' carries the WHEP playback URL (webRtcPlaybackUrl), not the
// HLS manifest URL. Confirmed via live testing (2026-08-13): direct HLS
// manifest fetching does not work for WHIP/WebRTC-ingested content on
// this account (the manifest endpoint returns an empty 204 indefinitely,
// even for a confirmed-healthy, actively-flowing broadcast) — only
// WebRTC (WHEP) playback does. Since the browser broadcaster (the
// primary supplier path) publishes via WHIP, its sessions must be
// consumed via WHEP, not HLS.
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

// Ownership-checked, same pattern as every other live-sessions query:
// explicit .eq('supplier_id', supplierId), not inferred from row
// visibility alone — live_sessions has a public-read policy for Live
// sessions, so a plain lookup by id could otherwise resolve for a
// session that isn't the caller's own.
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
    // Covers both a genuinely missing id and a pre-Milestone-A legacy
    // Live session that never got one.
    return { status: 'no_stream_id' }
  }

  // A real Cloudflare call, not just trusting the locally-stored id:
  // confirms the live input still exists and Cloudflare is reachable,
  // and gives us the ingest object webRtcPlaybackUrl is derived from.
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