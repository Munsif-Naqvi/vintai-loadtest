import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Broadcast heartbeat (2026-10-12). Called by BrowserBroadcaster every
// few seconds while its WebRTC connection to Cloudflare is connected. The
// first accepted heartbeat is the server's confirmation that broadcasting
// has started (record_broadcast_heartbeat() sets broadcast_started_at
// once); later ones keep the 90-second reconnection window open.
//
// A Route Handler rather than a Server Action on purpose: Next.js runs a
// client's Server Actions one at a time, so a heartbeat would queue
// behind a long-running action on the same page (e.g. AI grading
// analysis) and the broadcast would look interrupted while it wasn't.
//
// Authorization is the RPC's: supplier_id = auth.uid(), and
// live_sessions_update_own (verified suppliers only) still applies.
export async function POST(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ active: false, error: 'Not signed in.' }, { status: 401 })
  }

  const { data, error } = await supabase.rpc('record_broadcast_heartbeat', {
    p_live_session_id: sessionId,
  })

  if (error) {
    // Transient failure: the broadcaster keeps trying, and the recovery
    // window covers a short outage.
    return NextResponse.json({ active: true, recorded: false }, { status: 503 })
  }

  const row = Array.isArray(data) ? data[0] : undefined

  if (!row) {
    // Not Live any more, not this supplier's, or past a deadline — the
    // session is over and must not be resumed.
    return NextResponse.json({ active: false }, { status: 409 })
  }

  return NextResponse.json({
    active: true,
    recorded: true,
    broadcastStartedAt: row.broadcast_started_at,
    broadcastLastSeenAt: row.broadcast_last_seen_at,
    serverNow: row.server_now,
  })
}
