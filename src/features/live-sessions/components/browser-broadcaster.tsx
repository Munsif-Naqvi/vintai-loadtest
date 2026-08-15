'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getBroadcastConnectionInfo } from '../queries/get-broadcast-connection-info'

interface BrowserBroadcasterProps {
  sessionId: string
}

// Imperative handle (Milestone D): lets a parent component — the new
// inline live-grading panel — capture still frames from the SAME camera
// stream this component is already broadcasting to Cloudflare, without
// opening a second getUserMedia() session, without stopping/restarting
// WebRTC, and without knowing anything about this component's internal
// refs/state. captureFrame() mirrors GradingCaptureCamera's exact
// canvas-draw capture mechanism (same drawImage + toBlob('image/jpeg',
// 0.9) approach), just reading from this component's own already-active
// local video element instead of a dedicated capture-only camera. This
// also means it automatically reflects whichever physical camera is
// currently active — including after a front/back switch — since it
// reads the live video element's current frame at the moment of the
// call, not a cached reference to any particular track.
export interface BrowserBroadcasterHandle {
  captureFrame: () => Promise<Blob | null>
  isLive: () => boolean
}

type BroadcastState =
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

// Cloudflare's own public STUN server. This is a reasonable, widely-used
// default for WebRTC NAT traversal, but it is an assumption, not
// something verified via live testing in this project — flagged
// explicitly in the milestone report.
// stun.cloudflare.com was never independently confirmed reachable — if
// it was contributing to the slow connection times, Google's public STUN
// server is a long-established, independently reliable fallback.
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
]

// Browser-native broadcaster (Milestone C). Captures camera/mic via
// getUserMedia, then publishes directly to Cloudflare's WHIP endpoint via
// RTCPeerConnection — media never passes through our Next.js server.
// Camera is only requested on an explicit tap, matching the established
// cross-browser-safe pattern (see GradingCaptureCamera) rather than
// firing automatically on mount.
export const BrowserBroadcaster = forwardRef<BrowserBroadcasterHandle, BrowserBroadcasterProps>(
  function BrowserBroadcaster({ sessionId }, ref) {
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

    useEffect(() => {
      return () => {
        stopEverything()
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

  // (An orientation-change listener that auto-reopened the camera on
  // rotation lived here previously, as part of the now-abandoned
  // orientation auto-correction effort — see webrtc-player.tsx and the
  // comment in startCamera() above for the final product decision.
  // Removed entirely: it served no purpose once that goal was dropped,
  // and it was the source of an earlier concurrency risk racing against
  // manual camera-switch calls.)

  function stopEverything() {
    pcRef.current?.close()
    pcRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }


  // One retry with a longer delay if the first attempt hits the
  // "camera still busy" race described in switchCamera() above. Only
  // retries specifically on NotReadableError — any other error (e.g.
  // permission denied) is not the kind of transient timing issue this
  // is meant to work around, and is re-thrown immediately.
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

  // Temporary diagnostic logging — remove once mobile playback quality
  // is confirmed acceptable. Polls the actual outbound video stats
  // (resolution, framerate, bitrate) being SENT from this browser, so it
  // can be directly compared against what the viewer's inbound stats
  // show — the only way to tell whether quality loss happens at capture
  // (source) or in transit/on the receiving end.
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
    // Device labels are only populated once permission has been granted
    // at least once (browser privacy behavior) — this is called after a
    // successful getUserMedia call, not before.
    const devices = await navigator.mediaDevices.enumerateDevices()
    const videoInputs = devices.filter((device) => device.kind === 'videoinput')

    // Temporary diagnostic logging — remove once camera switching is
    // confirmed working on mobile. Shows exactly what the browser
    // reports as available cameras (deviceId + label), which is the
    // first thing that needs confirming: are distinct front/back
    // cameras even being enumerated at all on this device/browser?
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
      // Product decision (2026-08-16), final: after multiple orientation
      // auto-correction approaches (canvas-based rotation, and
      // landscape-biased capture constraints tried here previously) all
      // failed to reliably produce correctly-oriented landscape video
      // from a physically-landscape-held phone, that goal was abandoned.
      // Portrait broadcasting is the confirmed, reliable, expected
      // posture; a landscape-held broadcast displaying sideways is an
      // accepted tradeoff (see webrtc-player.tsx for the corresponding
      // viewer-side decision — a fixed landscape frame with object-cover,
      // no letterboxing). No orientation-specific capture constraints
      // are requested here anymore — plain facingMode/deviceId only.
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

      // Temporary diagnostic logging — remove once audio is confirmed
      // stable. MediaStreamTrack fires real 'mute'/'unmute'/'ended'
      // events when the OS or another application interrupts access to
      // the underlying device — exactly the class of event that would
      // explain audio silently stopping mid-broadcast with no error
      // anywhere in our own code.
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

    // Guards against two overlapping switchCamera calls fighting over
    // the same camera hardware — a real risk once the orientation-change
    // handler was added, since it can fire this automatically at the
    // same time as a manual dropdown selection. Two concurrent calls
    // stopping/requesting tracks against each other is a plausible cause
    // of NotReadableError independent of the delay/retry logic below.
    if (isSwitchingCameraRef.current) {
      console.warn('[Broadcaster] switchCamera already in progress — ignoring this call.')
      return
    }
    isSwitchingCameraRef.current = true

    console.log('[Broadcaster] switchCamera requested deviceId:', deviceId)

    // Stop the OLD camera before requesting the NEW one — not after.
    // Confirmed via live testing (2026-08-16): requesting a second
    // camera while the first is still held open fails on mobile with
    // NotReadableError ("Could not start video source"). Many mobile
    // browsers (Android Chrome in particular) don't allow two
    // simultaneous camera captures; releasing the old one first avoids
    // this entirely. The video sender briefly has no outgoing track
    // between these two steps — a short gap, not a dropped connection.
    const oldVideoTrack = streamRef.current.getVideoTracks()[0]
    if (oldVideoTrack) {
      streamRef.current.removeTrack(oldVideoTrack)
      oldVideoTrack.stop()
    }

    // track.stop() returns immediately in JS, but the OS/hardware
    // release of the camera can lag slightly behind that — confirmed
    // via live testing (2026-08-16) that stopping immediately before
    // requesting still sometimes races the OS. A short wait, plus a
    // single retry with a longer wait if the first attempt still hits
    // NotReadableError, is a standard mitigation for this exact class of
    // "device still busy" timing issue.
    await new Promise((resolve) => setTimeout(resolve, 250))

    try {
      const newStream = await acquireCameraWithRetry(deviceId)
      const newVideoTrack = newStream.getVideoTracks()[0]
      if (!newVideoTrack) {
        console.warn('[Broadcaster] switchCamera: no video track in the new stream.')
        return
      }

      // Temporary diagnostic logging — remove once camera switching is
      // confirmed working on mobile. Compares what was requested against
      // what the browser actually returned — on mobile, deviceId-based
      // selection is known to be less reliable than facingMode-based
      // selection in some browsers, and this will show whether that's
      // happening here (e.g. facingMode/label not actually changing).
      console.log('[Broadcaster] switchCamera resulting track settings:', {
        requestedDeviceId: deviceId,
        actualSettings: newVideoTrack.getSettings(),
        label: newVideoTrack.label,
      })

      // While actively broadcasting: replace the outgoing track in place
      // via RTCRtpSender.replaceTrack(), rather than tearing down and
      // recreating the peer connection/session — this is the standard
      // WebRTC mechanism for exactly this case, and does not require
      // renegotiation for a same-kind track swap. (Restored after
      // briefly being removed during the canvas-rotation experiment,
      // which routed video through a canvas intermediary that made this
      // unnecessary — that approach was reverted, so this is needed
      // again.)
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
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
      pcRef.current = pc

      // Sends the raw camera/mic tracks directly — the canvas-based
      // rotation-correction pipeline was tried and reverted (confirmed
      // via live testing 2026-08-16 not to work reliably, plus it added
      // a real performance cost). Landscape orientation is instead
      // requested directly at capture time via getUserMedia's width/
      // height constraints in startCamera()/acquireCameraWithRetry().
      streamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, streamRef.current as MediaStream)
      })

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setState('live')
          startOutboundStatsLogging(pc)
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setState('connection_lost')
        } else if (pc.connectionState === 'closed') {
          setState((current) => (current === 'ending' ? 'ended' : current))
        }
      }

      // Force H.264: browsers default to VP8/VP9 for WebRTC unless told
      // otherwise, but every confirmed-working test throughout this
      // project's Cloudflare integration (OBS's x264 encoder) used
      // H.264 specifically. Cloudflare's live transcoder producing HLS
      // output for the iframe/playback path may not handle VP8/VP9 the
      // same way it handles H.264 — this is an untested hypothesis, not
      // a confirmed Cloudflare limitation, but it directly matches the
      // one variable that changed between "OBS ingest worked" and
      // "browser WebRTC ingest connects but never produces playable
      // output." setCodecPreferences() must run after addTrack() (which
      // creates the transceiver) and before createOffer() to affect the
      // resulting SDP.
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

      // WHIP is non-trickle: the full offer (with all gathered ICE
      // candidates) is sent in a single POST, rather than trickling
      // candidates over a separate signaling channel.
      await waitForIceGatheringComplete(pc)

      const response = await fetch(connectionInfo.webRtcPublishUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/sdp' },
        body: pc.localDescription?.sdp ?? '',
      })

      if (!response.ok) {
        throw new Error('WHIP publish request failed.')
      }

      // Per the WHIP spec, a Location header identifies this publish
      // session's own resource, used later to explicitly terminate it.
      // Whether this header is actually readable depends on Cloudflare
      // exposing it via CORS (Access-Control-Expose-Headers) — not
      // verified via live testing. If it's unavailable, cleanup falls
      // back to simply closing the peer connection locally, which
      // Cloudflare will detect as an ICE disconnection.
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
        // Best-effort — closing the peer connection below is the
        // guaranteed local cleanup regardless of whether this succeeds.
      }
    }

    pcRef.current?.close()
    pcRef.current = null
    whipResourceUrlRef.current = null
    setState('ended')
  }

  function waitForIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
    // Bounded, not indefinite: waiting for iceGatheringState === 'complete'
    // with no timeout means a single slow/stalled candidate type (e.g. an
    // unreachable STUN server) can block the entire connection for tens
    // of seconds, even though a perfectly usable connection is often
    // achievable with just the candidates gathered in the first couple
    // of seconds. Confirmed via live testing (2026-08-13) to be
    // contributing to a ~30s connection delay.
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

  return (
    <div className="flex flex-col gap-3 rounded-md border border-input p-4">
      <p className="text-sm font-medium">Broadcast from this device</p>

      <div className="aspect-[3/4] w-full max-w-xs overflow-hidden rounded-md bg-black">
        {/* Local raw preview — muted, since monitoring the supplier's own
            mic back to them would cause feedback. */}
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full object-cover"
        />
      </div>

      {state === 'idle' && (
        <Button type="button" onClick={() => startCamera()}>
          Enable Camera
        </Button>
      )}

      {state === 'requesting_camera' && (
        <p className="text-sm text-muted-foreground">Requesting camera access…</p>
      )}

      {(state === 'permission_denied' || state === 'camera_unavailable') && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-destructive">{errorMessage}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => startCamera()}>
            Try Again
          </Button>
        </div>
      )}

      {(state === 'ready' ||
        state === 'connecting' ||
        state === 'live' ||
        state === 'connection_lost') && (
        <div className="flex flex-col gap-2">
          {cameras.length > 1 && (
            <select
              value={selectedDeviceId ?? ''}
              onChange={(event) => switchCamera(event.target.value)}
              className="rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            >
              {cameras.map((camera) => (
                <option key={camera.deviceId} value={camera.deviceId}>
                  {camera.label || 'Camera'}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={toggleMute}>
              {isMuted ? 'Unmute Mic' : 'Mute Mic'}
            </Button>

            {(state === 'ready' || state === 'connection_lost') && (
              <Button type="button" size="sm" onClick={startBroadcast}>
                {state === 'connection_lost' ? 'Reconnect' : 'Start Broadcasting'}
              </Button>
            )}

            {(state === 'connecting' || state === 'live') && (
              <Button type="button" variant="outline" size="sm" onClick={stopBroadcast}>
                Stop Broadcasting
              </Button>
            )}
          </div>

          {state === 'connecting' && <p className="text-xs text-muted-foreground">Connecting…</p>}
          {state === 'live' && <p className="text-xs text-emerald-600">Live — broadcasting</p>}
          {state === 'connection_lost' && (
            <p className="text-xs text-destructive">
              Broadcast connection lost. Tap Reconnect to resume.
            </p>
          )}
          {errorMessage && state === 'ready' && (
            <p className="text-xs text-destructive">{errorMessage}</p>
          )}
        </div>
      )}

      {state === 'ending' && <p className="text-sm text-muted-foreground">Ending…</p>}
      {state === 'ended' && <p className="text-sm text-muted-foreground">Broadcast ended.</p>}
    </div>
  )
  }
)