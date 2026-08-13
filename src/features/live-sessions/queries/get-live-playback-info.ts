import type { SupabaseClient } from '@supabase/supabase-js'
import { getLiveInput } from '@/lib/cloudflare/stream'

// Deliberately does NOT attempt to distinguish "broadcaster connected"
// from "broadcaster not yet connected" via Cloudflare's live input status
// field — that field's exact shape isn't something this codebase has
// verified against a real API response, and guessing at it risks
// shipping code that silently does the wrong thing. Instead, 'ready'
// covers both cases: the video UID is handed to Cloudflare's own Stream
// Player, which reliably shows its own native waiting/loading state
// until the broadcast actually starts, and reliably switches to playing
// once it does — that distinction is Cloudflare's player's job, not
// re-implemented here.
export type LivePlaybackInfo =
  | { status: 'not_found' }
  | { status: 'ended' }
  | { status: 'no_stream_id' }
  | { status: 'cloudflare_error' }
  | { status: 'ready'; videoUid: string }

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
  // confirms the live input still exists and Cloudflare is reachable
  // before handing the UID to the client player.
  try {
    await getLiveInput(data.cloudflare_stream_id)
  } catch {
    return { status: 'cloudflare_error' }
  }

  return { status: 'ready', videoUid: data.cloudflare_stream_id }
}