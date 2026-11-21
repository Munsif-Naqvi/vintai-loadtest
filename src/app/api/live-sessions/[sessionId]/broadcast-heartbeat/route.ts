import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getSessionUserId } from '@/lib/supabase/session-user'
import { recordBroadcastHeartbeat } from '@/features/live-sessions/server/record-heartbeat-core'

// Sent by BrowserBroadcaster while WebRTC is connected. The first accepted
// heartbeat marks the broadcast start; later ones keep the 90 s recovery
// window open. A Route Handler, not a Server Action: those run one at a
// time, so a heartbeat would queue behind e.g. AI grading and look like a
// dropped broadcast. Authorization is the RPC's (supplier_id = auth.uid(),
// Verified).
export async function POST(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params
  const supabase = await createClient()

  // Checked locally (hot path); the RPC still decides who may heartbeat.
  const userId = await getSessionUserId(supabase)

  if (!userId) {
    return NextResponse.json({ active: false, error: 'Not signed in.' }, { status: 401 })
  }

  const result = await recordBroadcastHeartbeat({ supabase }, sessionId)

  if (result.status === 'unavailable') {
    // Transient: the broadcaster retries; the recovery window covers it.
    return NextResponse.json({ active: true, recorded: false }, { status: 503 })
  }

  if (result.status === 'inactive') {
    // Not Live, not theirs, or past a deadline: over, never resumed.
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
