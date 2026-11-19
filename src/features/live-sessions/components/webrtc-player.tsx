'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
interface WebRtcPlayerProps {
  playbackUrl: string
}

// Video only. Viewers are counted by the session's live room (their
// WebSocket connection), not by the player; see useLiveRoom.

type PlaybackState = 'connecting' | 'live' | 'connection_lost' | 'error'

// WHEP playback. HLS manifest playback doesn't work for WHIP-ingested
// inputs on this account (manifest returns 204 indefinitely).
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
]
const RETRY_DELAYS_MS = [2000, 3000, 5000, 5000, 8000, 8000, 10000]

export function WebRtcPlayer({ playbackUrl }: WebRtcPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const [state, setState] = useState<PlaybackState>('connecting')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [retryIndex, setRetryIndex] = useState(0)
  const [manualRetryToken, setManualRetryToken] = useState(0)

  // Temporary diagnostic logging: remove once mobile playback quality is
  // confirmed acceptable.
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

    function waitForIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
      // Bounded ICE gathering wait, same as BrowserBroadcaster.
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

        pc.addTransceiver('video', { direction: 'recvonly' })
        pc.addTransceiver('audio', { direction: 'recvonly' })

        const remoteStream = new MediaStream()
        let audioTrackGeneration = 0

        pc.ontrack = (event) => {
          remoteStream.addTrack(event.track)
          if (videoRef.current) {
            videoRef.current.srcObject = remoteStream
          }

          // Temporary diagnostic logging: remove once audio is confirmed stable.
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

              // A replacement track may or may not arrive. If none does
              // within the window, surface connection_lost so Reconnect
              // is offered instead of silently playing no audio.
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
          } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
            setState('connection_lost')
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
        // The broadcaster may not have started yet, so retry.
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
      pcRef.current?.close()
      pcRef.current = null
    }
  }, [playbackUrl, retryIndex, manualRetryToken])

  const [isMuted, setIsMuted] = useState(true)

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
      {/* Fixed 3:2 frame on every device; it never reshapes to the stream.
          Landscape-held broadcasts showing sideways is an accepted
          tradeoff (orientation correction was abandoned). object-cover
          crops rather than letterboxes. */}
      <div className="aspect-[3/2] w-full overflow-hidden rounded-md bg-black">
        {/* Starts muted so autoplay is allowed; the unmute button below
            provides the user gesture browsers require for audio. */}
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