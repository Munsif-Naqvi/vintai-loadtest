import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import {
  getPublicLiveSession,
  getActivePresentation,
} from '@/features/presentations/queries/get-presenting-context'
import { getPublicLivePlaybackInfo } from '@/features/live-sessions/queries/get-public-live-playback-info'
import { WebRtcPlayer } from '@/features/live-sessions/components/webrtc-player'
import { LiveGradingResultViewer } from '@/features/live-sessions/components/live-grading-result-viewer'

interface WatchPageProps {
  params: Promise<{ sessionId: string }>
}

// Deliberately minimal public viewer page (Milestone D). This exists
// only to give the Realtime grading-result delivery a real page to be
// tested against — it is explicitly NOT the "Reseller Live Viewer"
// milestone's final UX (listing browsing, Buy Now, order flow, etc. are
// all still out of scope here, unimplemented). No auth required: relies
// entirely on the existing public RLS policies (live_sessions_select_public,
// presentations_select_public) for what it's allowed to read.
export default async function WatchLiveSessionPage({ params }: WatchPageProps) {
  const { sessionId } = await params
  const supabase = await createClient()

  const session = await getPublicLiveSession(supabase, sessionId)

  if (!session || session.status !== 'Live') {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This live session is not currently available.
        </p>
        <Link href="/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Back to marketplace
        </Link>
      </main>
    )
  }

  const [activePresentation, playbackInfo] = await Promise.all([
    getActivePresentation(supabase, sessionId),
    getPublicLivePlaybackInfo(supabase, sessionId),
  ])

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Back to marketplace
        </Link>
        <h1 className="text-2xl font-semibold">{session.title}</h1>
      </div>

      {playbackInfo.status === 'ready' && (
        <WebRtcPlayer playbackUrl={playbackInfo.webRtcPlaybackUrl} />
      )}

      {playbackInfo.status === 'no_stream_id' && (
        <p className="text-sm text-muted-foreground">
          Playback is not currently available for this session.
        </p>
      )}

      {playbackInfo.status === 'cloudflare_error' && (
        <p className="text-sm text-muted-foreground">
          Playback could not be resolved right now. Please try again shortly.
        </p>
      )}

      <LiveGradingResultViewer
        liveSessionId={sessionId}
        activePresentationId={activePresentation?.id ?? null}
      />
    </main>
  )
}