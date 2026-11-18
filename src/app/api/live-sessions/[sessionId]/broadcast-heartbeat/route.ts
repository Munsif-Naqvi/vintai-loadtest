import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getSessionUserId } from '@/lib/supabase/session-user'
import { recordBroadcastHeartbeat } from '@/features/live-sessions/server/record-heartbeat-core'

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
// Authorization is the RPC's (supplier_id = auth.uid(), Verified
// supplier), via recordBroadcastHeartbeat(), which the mobile route will
// share. This route keeps the cookie auth and the response bodies
// BrowserBroadcaster reads (`active`, `recorded`).
export async function POST(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params
  const supabase = await createClient()

  // Every 15 s per live supplier: checked locally (see getSessionUserId).
  // Who may heartbeat which session is still the RPC's decision.
  const userId = await getSessionUserId(supabase)

  if (!userId) {
    return NextResponse.json({ active: false, error: 'Not signed in.' }, { status: 401 })
  }

  const result = await recordBroadcastHeartbeat({ supabase }, sessionId)

  if (result.status === 'unavailable') {
    // Transient failure: the broadcaster keeps trying, and the recovery
    // window covers a short outage.
    return NextResponse.json({ active: true, recorded: false }, { status: 503 })
  }

  if (result.status === 'inactive') {
    // Not Live any more, not this supplier's, or past a deadline — the
    // session is over and must not be resumed.
    return NextResponse.json({ active: false }, { status: 409 })
  }

  return NextResponse.json({
    active: true,
    recorded: true,
    broadcastStartedAt: result.broadcastStartedAt,
    broadcastLastSeenAt: result.broadcastLastSeenAt,
    serverNow: result.serverNow,
  })
}
