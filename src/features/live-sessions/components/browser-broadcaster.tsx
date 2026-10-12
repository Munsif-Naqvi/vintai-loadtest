'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getBroadcastConnectionInfo } from '../queries/get-broadcast-connection-info'
import { endLiveSessionForExplicitBroadcastStop } from '../actions/end-broadcast-on-stop'
import { BROADCAST_HEARTBEAT_INTERVAL_MS } from '../broadcast-lifecycle'

interface BrowserBroadcasterProps {
  sessionId: string
  topOverlay?: React.ReactNode
  onBroadcastStateChange?: (state: BroadcastState) => void
  // Broadcast heartbeat (2026-10-12) — see the heartbeat effect below.
  // onHeartbeat receives the server's authoritative broadcast timing;
  // onSessionTerminated fires when the server refuses a heartbeat because
  // the session is no longer Live (ended elsewhere, or past a deadline).
  onHeartbeat?: (heartbeat: BroadcastHeartbeat) => void
  onSessionTerminated?: () => void
}

export interface BroadcastHeartbeat {
  broadcastStartedAt: string
  broadcastLastSeenAt: string
  serverNow: string
}

function MicIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5.5" y="1.5" width="4" height="7" rx="2" />
      <path d="M3 7.5a4.5 4.5 0 009 0M7.5 12v2" />
      {muted && <path d="M1.5 1.5l12 12" />}
    </svg>
  )
}
export interface BrowserBroadcasterHandle {
  captureFrame: () => Promise<Blob | null>
  isLive: () => boolean
}

export type BroadcastState =
  | 'idle'
  | 'requesting_camera'
  | 'camera_unavailable'
  | 'permission_denied'
  | 'ready'
  | 'connecting'
  | 'live'
  | 'connection_lost'
  | 'ending'
  | 'ended'

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
]
export const BrowserBroadcaster = forwardRef<BrowserBroadcasterHandle, BrowserBroadcasterProps>(
  function BrowserBroadcaster(
    { sessionId, topOverlay, onBroadcastStateChange, onHeartbeat, onSessionTerminated },
    ref
  ) {
    const localVideoRef = useRef<HTMLVideoElement>(null)
    const streamRef = useRef<MediaStream | null>(null)
    const pcRef = useRef<RTCPeerConnection | null>(null)
    const whipResourceUrlRef = useRef<string | null>(null)
    const isSwitchingCameraRef = useRef(false)

    const [state, setState] = useState<BroadcastState>('idle')
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
    const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null)
    const [isMuted, setIsMuted] = useState(false)

    useEffect(() => {
      onBroadcastStateChange?.(state)
    }, [state, onBroadcastStateChange])

    const onHeartbeatRef = useRef(onHeartbeat)
    const onSessionTerminatedRef = useRef(onSessionTerminated)
    useEffect(() => {
      onHeartbeatRef.current = onHeartbeat
      onSessionTerminatedRef.current = onSessionTerminated
    })

    // Broadcast heartbeat (2026-10-12): only while the WebRTC connection
    // to Cloudflare is actually connected ('live'). The first accepted
    // heartbeat is what the server records as the broadcast start; later
    // ones keep the reconnection window open. Nothing is sent while
    // reconnecting, after an explicit stop ('ending'/'ended'), or before
    // Start Broadcasting — so an intentional stop never looks like a
    // dropped connection, and a dropped one runs down the server's
    // 90-second recovery window. If the server refuses (the session isn't
    // Live any more), the broadcast is torn down locally without calling
    // endLiveSession — the session already ended elsewhere.
    useEffect(() => {
      if (state !== 'live') {
        return
      }

      let cancelled = false

      async function beat() {
        try {
          const response = await fetch(`/api/live-sessions/${sessionId}/broadcast-heartbeat`, {
            method: 'POST',
          })
          const body = await response.json().catch(() => null)
          if (cancelled) {
            return
          }
          if (body?.active === false) {
            cancelled = true
            stopEverything()
            whipResourceUrlRef.current = null
            setState('ended')
            onSessionTerminatedRef.current?.()
            return
          }
          if (body?.recorded) {
            onHeartbeatRef.current?.({
              broadcastStartedAt: body.broadcastStartedAt,
              broadcastLastSeenAt: body.broadcastLastSeenAt,
              serverNow: body.serverNow,
            })
          }
        } catch {
          // Network blip: keep trying; the server's recovery window
          // covers a short outage.
        }
      }

      beat()
      const interval = setInterval(beat, BROADCAST_HEARTBEAT_INTERVAL_MS)
      return () => {
        cancelled = true
        clearInterval(interval)
      }
    }, [state, sessionId])

    useImperativeHandle(
      ref,
      () => ({
        captureFrame: async () => {
          const video = localVideoRef.current
          if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
            return null
          }

          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          const context = canvas.getContext('2d')
          if (!context) {
            return null
          }
          context.drawImage(video, 0, 0)

          return new Promise<Blob | null>((resolve) =>
            canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.9)
          )
        },
        isLive: () => state === 'live',
      }),
      [state]
    )

  function stopEverything() {
    pcRef.current?.close()
    pcRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

    useEffect(() => {
      return () => {
        stopEverything()
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

  async function acquireCameraWithRetry(deviceId: string): Promise<MediaStream> {
    const videoConstraints = { deviceId: { exact: deviceId } }
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      })
    } catch (error) {
      const isNotReadable = error instanceof DOMException && error.name === 'NotReadableError'
      if (!isNotReadable) {
        throw error
      }
      console.warn('[Broadcaster] Camera still busy, retrying once after a longer delay.')
      await new Promise((resolve) => setTimeout(resolve, 600))
      return navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      })
    }
  }

  function startOutboundStatsLogging(pc: RTCPeerConnection) {
    const interval = setInterval(async () => {
      if (pc.connectionState !== 'connected') {
        clearInterval(interval)
        return
      }
      const stats = await pc.getStats()
      stats.forEach((report) => {
        if (report.type === 'outbound-rtp' && report.kind === 'video') {
          console.log('[Broadcaster] outbound video stats:', {
            frameWidth: report.frameWidth,
            frameHeight: report.frameHeight,
            framesPerSecond: report.framesPerSecond,
            bytesSent: report.bytesSent,
            targetBitrate: report.targetBitrate,
            qualityLimitationReason: report.qualityLimitationReason,
          })
        }
      })
    }, 5000)
  }

  async function refreshCameraList() {
    // Device labels are only populated after permission is granted.
    const devices = await navigator.mediaDevices.enumerateDevices()
    const videoInputs = devices.filter((device) => device.kind === 'videoinput')

    // Temporary diagnostic logging: remove once camera switching is
    // confirmed working on mobile.
    console.log(
      '[Broadcaster] enumerated video input devices:',
      videoInputs.map((device) => ({ deviceId: device.deviceId, label: device.label }))
    )

    setCameras(videoInputs)
  }

  async function startCamera(deviceId?: string) {
    setState('requesting_camera')
    setErrorMessage(null)

    if (!navigator.mediaDevices?.getUserMedia) {
      setState('camera_unavailable')
      setErrorMessage(
        'Camera access requires a secure (HTTPS) connection. Please access this page over HTTPS.'
      )
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: { ideal: 'environment' } },
        audio: true,
      })

      streamRef.current = stream
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
      }

      const audioTrack = stream.getAudioTracks()[0]
      if (audioTrack) {
        console.log('[Broadcaster] audio track acquired:', {
          label: audioTrack.label,
          readyState: audioTrack.readyState,
          muted: audioTrack.muted,
          enabled: audioTrack.enabled,
        })
        audioTrack.addEventListener('mute', () => {
          console.warn('[Broadcaster] audio track MUTED (by browser/OS, not our UI).')
        })
        audioTrack.addEventListener('unmute', () => {
          console.warn('[Broadcaster] audio track unmuted.')
        })
        audioTrack.addEventListener('ended', () => {
          console.warn('[Broadcaster] audio track ENDED.')
        })
      } else {
        console.warn('[Broadcaster] No audio track was returned by getUserMedia.')
      }

      const videoTrack = stream.getVideoTracks()[0]
      if (videoTrack) {
        const settings = videoTrack.getSettings()
        if (settings.deviceId) {
          setSelectedDeviceId(settings.deviceId)
        }
      }

      await refreshCameraList()
      setState('ready')
    } catch (error) {
      const name = error instanceof DOMException ? error.name : 'UnknownError'
      if (name === 'NotAllowedError') {
        setState('permission_denied')
        setErrorMessage('Camera and microphone access was denied.')
      } else {
        setState('camera_unavailable')
        setErrorMessage(`Camera unavailable (${name}).`)
      }
    }
  }

  async function switchCamera(deviceId: string) {
    if (!streamRef.current) {
      return
    }

    if (isSwitchingCameraRef.current) {
      console.warn('[Broadcaster] switchCamera already in progress — ignoring this call.')
      return
    }
    isSwitchingCameraRef.current = true

    console.log('[Broadcaster] switchCamera requested deviceId:', deviceId)
    // Stop the old camera before requesting the new one, not after.
    // Confirmed via live testing (2026-08-16)
    const oldVideoTrack = streamRef.current.getVideoTracks()[0]
    if (oldVideoTrack) {
      streamRef.current.removeTrack(oldVideoTrack)
      oldVideoTrack.stop()
    }

    await new Promise((resolve) => setTimeout(resolve, 250))

    try {
      const newStream = await acquireCameraWithRetry(deviceId)
      const newVideoTrack = newStream.getVideoTracks()[0]
      if (!newVideoTrack) {
        console.warn('[Broadcaster] switchCamera: no video track in the new stream.')
        return
      }
      console.log('[Broadcaster] switchCamera resulting track settings:', {
        requestedDeviceId: deviceId,
        actualSettings: newVideoTrack.getSettings(),
        label: newVideoTrack.label,
      })
      if (pcRef.current) {
        const videoSender = pcRef.current
          .getSenders()
          .find((sender) => sender.track?.kind === 'video')
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack)
          console.log('[Broadcaster] replaceTrack() completed on the video sender.')
        } else {
          console.warn('[Broadcaster] switchCamera: no video sender found on the peer connection.')
        }
      }

      // Update the local MediaStream/preview to match.
      streamRef.current.addTrack(newVideoTrack)
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = streamRef.current
      }

      setSelectedDeviceId(deviceId)
    } catch (error) {
      console.error('[Broadcaster] switchCamera failed:', error)
      setErrorMessage('Could not switch camera.')
    } finally {
      isSwitchingCameraRef.current = false
    }
  }

  function toggleMute() {
    const audioTrack = streamRef.current?.getAudioTracks()[0]
    if (!audioTrack) {
      return
    }
    audioTrack.enabled = !audioTrack.enabled
    setIsMuted(!audioTrack.enabled)
  }

  async function startBroadcast() {
    if (!streamRef.current) {
      return
    }

    setState('connecting')
    setErrorMessage(null)

    const connectionInfo = await getBroadcastConnectionInfo(sessionId)

    if (!connectionInfo.success) {
      setState('ready')
      setErrorMessage(connectionInfo.error)
      return
    }

    try {
      // Reconnect replaces the dropped connection: close it first, so it
      // can't keep running alongside the new one.
      pcRef.current?.close()
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
      pcRef.current = pc

      streamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, streamRef.current as MediaStream)
      })

      pc.onconnectionstatechange = () => {
        // A replaced connection's late events (e.g. the dropped one finally
        // reaching 'failed' after a successful Reconnect) must not flip the
        // live broadcast back to connection_lost — that would stop the
        // heartbeat and let the server expire a session that is broadcasting.
        if (pcRef.current !== pc) {
          return
        }
        if (pc.connectionState === 'connected') {
          setState('live')
          startOutboundStatsLogging(pc)
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setState('connection_lost')
        } else if (pc.connectionState === 'closed') {
          setState((current) => (current === 'ending' ? 'ended' : current))
        }
      }
      const videoTransceiver = pc
        .getTransceivers()
        .find((transceiver) => transceiver.sender.track?.kind === 'video')

      if (videoTransceiver && 'setCodecPreferences' in videoTransceiver) {
        const capabilities = RTCRtpSender.getCapabilities('video')
        const h264Codecs = capabilities?.codecs.filter(
          (codec) => codec.mimeType.toLowerCase() === 'video/h264'
        )
        if (h264Codecs && h264Codecs.length > 0) {
          videoTransceiver.setCodecPreferences(h264Codecs)
        }
      }

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      await waitForIceGatheringComplete(pc)

      const response = await fetch(connectionInfo.webRtcPublishUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/sdp' },
        body: pc.localDescription?.sdp ?? '',
      })

      if (!response.ok) {
        throw new Error('WHIP publish request failed.')
      }

      const location = response.headers.get('Location')
      whipResourceUrlRef.current = location
        ? new URL(location, connectionInfo.webRtcPublishUrl).toString()
        : null

      const answerSdp = await response.text()
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp })
    } catch {
      setState('ready')
      setErrorMessage('The broadcast could not be started. Please try again.')
      pcRef.current?.close()
      pcRef.current = null
    }
  }

  async function stopBroadcast() {
    setState('ending')

    if (whipResourceUrlRef.current) {
      try {
        await fetch(whipResourceUrlRef.current, { method: 'DELETE' })
      } catch {
        // Best-effort; closing the peer connection below is the real cleanup.
      }
    }

    pcRef.current?.close()
    pcRef.current = null
    whipResourceUrlRef.current = null
    // Only an explicit stop ends the session; connection_lost never
    // reaches here.
    // state and never calls stopBroadcast).
    await endLiveSessionForExplicitBroadcastStop(sessionId)

    setState('ended')
  }

  function waitForIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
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

  // Single full-bleed, mobile-first video stage (portrait by default).
  const isControlsState =
    state === 'ready' || state === 'connecting' || state === 'live' || state === 'connection_lost'

  return (
    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-black lg:aspect-video">
  
      <video
        ref={localVideoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 h-full w-full object-cover"
      />

      {topOverlay}

      {state === 'idle' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 p-6">
          <Button type="button" variant="amber" onClick={() => startCamera()}>
            Enable Camera
          </Button>
        </div>
      )}

      {state === 'requesting_camera' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 p-6">
          <p className="text-sm text-white/70">Requesting camera access…</p>
        </div>
      )}

      {(state === 'permission_denied' || state === 'camera_unavailable') && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 p-6 text-center">
          <p className="text-sm font-medium text-white">Camera or microphone unavailable</p>
          <p className="text-xs text-white/60">{errorMessage}</p>
          <Button type="button" variant="secondary" size="sm" onClick={() => startCamera()}>
            Try again
          </Button>
        </div>
      )}

      {state === 'ending' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
          <p className="text-sm text-white/70">Ending…</p>
        </div>
      )}

      {state === 'ended' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
          <p className="text-sm text-white/70">Broadcast ended.</p>
        </div>
      )}

      {isControlsState && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 pt-8">
          {(state === 'connecting' ||
            state === 'live' ||
            state === 'connection_lost' ||
            errorMessage) && (
            <p
              className={`text-center text-xs font-medium ${
                state === 'connection_lost' || (errorMessage && state === 'ready')
                  ? 'text-red-300'
                  : state === 'live'
                    ? 'text-emerald-300'
                    : 'text-white/70'
              }`}
            >
              {state === 'connecting' && 'Connecting…'}
              {state === 'live' && 'Live, broadcasting'}
              {state === 'connection_lost' && 'Connection interrupted. Reconnecting… Tap Reconnect if it doesn’t resume.'}
              {errorMessage && state === 'ready' && errorMessage}
            </p>
          )}

          <div className="flex min-w-0 items-center justify-center gap-2">
            {cameras.length > 1 && (

              <label className="relative min-w-0 max-w-[55%] flex-1">
                <span className="sr-only">Choose camera</span>
                <select
                  value={selectedDeviceId ?? ''}
                  onChange={(event) => switchCamera(event.target.value)}
                  className="h-9 w-full truncate rounded-full border border-white/20 bg-black/50 px-3 text-xs text-white backdrop-blur-sm"
                >
                  {cameras.map((camera) => (
                    <option key={camera.deviceId} value={camera.deviceId} className="text-black">
                      {camera.label || 'Camera'}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-pressed={isMuted}
              className="flex size-9 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
            >
              <MicIcon muted={isMuted} />
            </button>

            {(state === 'ready' || state === 'connection_lost') && (
              <Button type="button" variant="amber" size="sm" onClick={startBroadcast}>
                {state === 'connection_lost' ? 'Reconnect' : 'Start Broadcasting'}
              </Button>
            )}

            {(state === 'connecting' || state === 'live') && (
              <Button type="button" variant="secondary" size="sm" onClick={stopBroadcast}>
                Stop Broadcasting
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
  }
)