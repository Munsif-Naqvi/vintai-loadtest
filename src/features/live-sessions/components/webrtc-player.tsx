'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  registerLiveSessionViewer,
  heartbeatLiveSessionViewer,
  unregisterLiveSessionViewer,
} from '../actions/viewer-presence'
import { VIEWER_HEARTBEAT_INTERVAL_MS } from '../hooks/viewer-presence-constants'

interface WebRtcPlayerProps {
  playbackUrl: string
  // Explicit opt-in. WebRtcPlayer is also rendered on the supplier's
  // own present page as a self-preview of their own broadcast — without
  // this being opt-in, that preview connection would incorrectly
  // register as a viewer, inflating the count by one every time a
  // supplier watches their own stream. Only the reseller-facing usage
  // (LiveViewerExperience) passes both of these; the supplier's preview
  // usage passes neither and this whole subsystem stays completely
  // inert there.
  liveSessionId?: string
  countAsViewer?: boolean
}

type PlaybackState = 'connecting' | 'live' | 'connection_lost' | 'error'

// WHEP (WebRTC-HTTP Egress Protocol) — the playback/subscribing
// counterpart to the WHIP publish flow already built in
// BrowserBroadcaster. Confirmed necessary via live testing (2026-08-13):
// direct HLS manifest playback (hls.js against .../manifest/video.m3u8)
// does not work for WHIP/WebRTC-ingested live inputs on this account —
// the manifest endpoint returns an empty 204 indefinitely even for a
// confirmed-healthy, actively-flowing broadcast. WHEP playback is the
// mechanism actually proven to work for this ingest path.
// stun.cloudflare.com was never independently confirmed reachable — if
// it was contributing to the slow connection times, Google's public STUN
// server is a long-established, independently reliable fallback.
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
]
const RETRY_DELAYS_MS = [2000, 3000, 5000, 5000, 8000, 8000, 10000]

export function WebRtcPlayer({ playbackUrl, liveSessionId, countAsViewer }: WebRtcPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const [state, setState] = useState<PlaybackState>('connecting')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [retryIndex, setRetryIndex] = useState(0)
  const [manualRetryToken, setManualRetryToken] = useState(0)

  // Viewer presence — persists across the WHOLE component lifetime, not
  // reset per connect-effect run. This distinction matters: retryIndex/
  // manualRetryToken changing re-runs the connect effect below (and
  // therefore re-runs ITS cleanup, which closes the old
  // RTCPeerConnection) on every retry — but a retry is a reconnect, not
  // the viewer leaving. Refs here (rather than effect-local state) are
  // what let a reconnect reuse the SAME viewer token instead of
  // registering a fresh one and inflating the count for what's really
  // one continuous viewer having a network blip. Only the outer,
  // empty-dependency effect further down (true unmount) clears these.
  const viewerTokenRef = useRef<string | null>(null)
  const heartbeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Temporary diagnostic logging — remove once mobile playback quality
  // is confirmed acceptable. Polls the actual inbound video stats
  // (resolution, framerate, packet loss) being RECEIVED here, for direct
  // comparison against the broadcaster's outbound stats — tells us
  // whether quality loss is happening at the source or in transit/on
  // the receiving end.
  function startInboundStatsLogging(pc: RTCPeerConnection) {
    const interval = setInterval(async () => {
      if (pc.connectionState !== 'connected') {
        clearInterval(interval)
        return
      }
      const stats = await pc.getStats()
      stats.forEach((report) => {
        if (report.type === 'inbound-rtp' && report.kind === 'video') {
          console.log('[WebRtcPlayer] inbound video stats:', {
            frameWidth: report.frameWidth,
            frameHeight: report.frameHeight,
            framesPerSecond: report.framesPerSecond,
            bytesReceived: report.bytesReceived,
            packetsLost: report.packetsLost,
            jitter: report.jitter,
            freezeCount: report.freezeCount,
          })
        }
      })
    }, 5000)
  }

  useEffect(() => {
    let cancelled = false

    // Auxiliary only — every operation here is independently
    // fire-and-forget; nothing in this function can throw in a way that
    // affects the surrounding playback connection. Registers exactly
    // once per component lifetime (guarded by viewerTokenRef already
    // being set) — a reconnect calling this again is a no-op past that
    // guard, which is the whole point.
    async function startViewerPresenceIfNeeded() {
      if (!countAsViewer || !liveSessionId || viewerTokenRef.current) {
        return
      }
      const token = await registerLiveSessionViewer(liveSessionId)
      if (cancelled || !token) {
        return
      }
      viewerTokenRef.current = token
      startHeartbeat(token, liveSessionId)
    }

    function startHeartbeat(token: string, sessionId: string) {
      if (heartbeatIntervalRef.current) {
        return
      }
      heartbeatIntervalRef.current = setInterval(async () => {
        const stillPresent = await heartbeatLiveSessionViewer(token, sessionId)
        // A heartbeat reporting the token is gone (expired server-side,
        // e.g. after an unusually long connection_lost period) is
        // self-healed by simply clearing the ref — the next successful
        // 'connected' transition will register a fresh token. Never
        // surfaced to the viewer; this is purely internal bookkeeping.
        if (!stillPresent && viewerTokenRef.current === token) {
          viewerTokenRef.current = null
          stopHeartbeat()
        }
      }, VIEWER_HEARTBEAT_INTERVAL_MS)
    }

    function stopHeartbeat() {
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current)
        heartbeatIntervalRef.current = null
      }
    }

    function waitForIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
      // Same bounded-wait fix as BrowserBroadcaster — see that file's
      // comment for the full reasoning. Confirmed via live testing
      // (2026-08-13) to be contributing to slow connection establishment
      // on both the publish and playback sides.
      const ICE_GATHERING_TIMEOUT_MS = 2000

      if (pc.iceGatheringState === 'complete') {
        return Promise.resolve()
      }
      return new Promise((resolve) => {
        let resolved = false
        function finish() {
          if (resolved) {
            return
          }
          resolved = true
          pc.removeEventListener('icegatheringstatechange', check)
          clearTimeout(timeout)
          resolve()
        }
        function check() {
          if (pc.iceGatheringState === 'complete') {
            finish()
          }
        }
        const timeout = setTimeout(finish, ICE_GATHERING_TIMEOUT_MS)
        pc.addEventListener('icegatheringstatechange', check)
      })
    }

    async function connect() {
      setState('connecting')
      setErrorMessage(null)

      try {
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
        pcRef.current = pc

        // recvonly: this connection only receives media, it never
        // publishes anything — the opposite of BrowserBroadcaster's
        // sendonly setup.
        pc.addTransceiver('video', { direction: 'recvonly' })
        pc.addTransceiver('audio', { direction: 'recvonly' })

        const remoteStream = new MediaStream()
        let audioTrackGeneration = 0

        pc.ontrack = (event) => {
          remoteStream.addTrack(event.track)
          if (videoRef.current) {
            videoRef.current.srcObject = remoteStream
          }

          // Temporary diagnostic logging — remove once audio is
          // confirmed stable. Mirrors the same listeners added on the
          // broadcaster's outgoing track, on the receiving side.
          if (event.track.kind === 'audio') {
            const thisGeneration = ++audioTrackGeneration

            console.log('[WebRtcPlayer] remote audio track received:', {
              readyState: event.track.readyState,
              muted: event.track.muted,
              enabled: event.track.enabled,
            })
            event.track.addEventListener('mute', () => {
              console.warn('[WebRtcPlayer] remote audio track MUTED.')
            })
            event.track.addEventListener('unmute', () => {
              console.warn('[WebRtcPlayer] remote audio track unmuted.')
            })
            event.track.addEventListener('ended', () => {
              console.warn('[WebRtcPlayer] remote audio track ENDED.')

              // Confirmed via live testing (2026-08-13): an ended audio
              // track can be followed by a fresh replacement track
              // (self-healing) — but nothing guarantees that happens.
              // Without this, a case where no replacement arrives (or
              // arrives too late) leaves the viewer with permanently
              // silent audio and zero indication anything is wrong.
              // Give a replacement a window to show up (tracked via
              // audioTrackGeneration incrementing on every new audio
              // track); if none does, surface it as connection_lost so
              // Reconnect is available instead of failing silently.
              setTimeout(() => {
                if (!cancelled && audioTrackGeneration === thisGeneration) {
                  console.warn(
                    '[WebRtcPlayer] No replacement audio track arrived — surfacing as connection_lost.'
                  )
                  setState('connection_lost')
                }
              }, 6000)
            })
          }
        }

        pc.onconnectionstatechange = () => {
          if (cancelled) {
            return
          }
          if (pc.connectionState === 'connected') {
            setState('live')
            setRetryIndex(0)
            startInboundStatsLogging(pc)
            startViewerPresenceIfNeeded()
          } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
            setState('connection_lost')
            // Stop heartbeating a dead connection, but deliberately do
            // NOT unregister/clear viewerTokenRef here — a reconnect
            // (via the retry mechanism below, or the manual Reconnect
            // button) may revive the same underlying viewing session,
            // and reusing the existing token avoids inflating the count
            // for what's really one viewer having a network blip. If
            // the viewer genuinely doesn't come back, server-side
            // expiration (not this event) is what removes them from the
            // count — exactly the "never depend exclusively on the
            // leave event" principle this feature is built around.
            stopHeartbeat()
          }
        }

        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        await waitForIceGatheringComplete(pc)

        const response = await fetch(playbackUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/sdp' },
          body: pc.localDescription?.sdp ?? '',
        })

        if (!response.ok) {
          throw new Error('WHEP playback request failed.')
        }

        const answerSdp = await response.text()
        await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp })
      } catch {
        if (cancelled) {
          return
        }
        // Retries — the broadcaster may not have started yet, mirroring
        // the same "load before broadcast starts" scenario handled
        // elsewhere in this feature.
        if (retryIndex < RETRY_DELAYS_MS.length) {
          setTimeout(() => {
            if (!cancelled) {
              setRetryIndex((index) => index + 1)
            }
          }, RETRY_DELAYS_MS[retryIndex])
        } else {
          setState('error')
          setErrorMessage('Playback could not be started.')
        }
      }
    }

    connect()

    return () => {
      cancelled = true
      stopHeartbeat()
      pcRef.current?.close()
      pcRef.current = null
    }
  }, [playbackUrl, retryIndex, manualRetryToken, countAsViewer, liveSessionId])

  // True unmount only (empty dependency array) — this is deliberately a
  // SEPARATE effect from the connect effect above, whose cleanup runs on
  // every retry, not just when the viewer actually leaves the page.
  // Attempts a best-effort unregister; per the spec, this is an
  // optimization only, never the correctness mechanism — if it fails
  // silently (tab killed, network gone), server-side expiration is what
  // actually removes this viewer from the count.
  useEffect(() => {
    return () => {
      if (viewerTokenRef.current) {
        unregisterLiveSessionViewer(viewerTokenRef.current)
        viewerTokenRef.current = null
      }
    }
  }, [])

  const [isMuted, setIsMuted] = useState(true)


  // (Dynamic per-stream resizing was tried and reverted here twice —
  // see git history / prior session notes if curious. The "confirmed
  // working" mobile-to-mobile test it was based on turned out to be a
  // same-device test artifact (broadcaster and viewer open on the same
  // phone, which just reflects OS-level display rotation, not real
  // cross-device WebRTC dimension propagation) — never actually
  // validated. A fixed container removes the need to trust that
  // propagation at all. See the container comment below for the final
  // reasoning.)



  function retryNow() {
    setRetryIndex(0)
    setManualRetryToken((token) => token + 1)
  }

  function toggleMute() {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted
    }
    setIsMuted((muted) => !muted)
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Fixed 3:2 landscape frame, identical on every device — never
          reshapes based on the incoming stream. Product decision
          (2026-08-16), final: after multiple approaches (dynamic
          resizing, canvas-based rotation compensation, landscape-biased
          capture constraints) all failed to reliably produce correctly-
          oriented landscape video from a physically-landscape-held
          phone, orientation auto-correction was abandoned as a goal.
          Supplier broadcasting in portrait is the confirmed, reliable,
          expected posture; a landscape-held broadcast displaying
          sideways is an accepted, deliberately unfixed tradeoff, not a
          bug to chase further. object-cover (not object-contain) fills
          this frame completely — no letterbox/pillarbox bars — cropping
          the content as needed rather than shrinking it to fit. Changed
          from 16:9 to 3:2 (2026-08-17) — a less aggressive crop on a
          portrait source, per feedback on the 16:9 version cropping too
          much of what the supplier is presenting. */}
      <div className="aspect-[3/2] w-full overflow-hidden rounded-md bg-black">
        {/* Starts muted so autoplay is reliably permitted by the
            browser without requiring a prior gesture — this is NOT the
            local preview (that one is correctly muted permanently, to
            avoid feedback from the supplier's own mic). This is the
            remote stream; muting it silences real audio for the viewer,
            so an explicit unmute control (a genuine click, which
            browsers allow to enable audio) is provided below. */}
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          controls
          className="h-full w-full object-cover"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {state === 'connecting' && 'Connecting…'}
          {state === 'live' && 'Live'}
          {state === 'connection_lost' && 'Connection lost.'}
          {state === 'error' && (errorMessage ?? 'Playback could not be started.')}
        </p>
        <div className="flex items-center gap-2">
          {state === 'live' && (
            <Button type="button" variant="outline" size="sm" onClick={toggleMute}>
              {isMuted ? 'Unmute' : 'Mute'}
            </Button>
          )}
          {(state === 'connection_lost' || state === 'error') && (
            <Button type="button" variant="outline" size="sm" onClick={retryNow}>
              Reconnect
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}