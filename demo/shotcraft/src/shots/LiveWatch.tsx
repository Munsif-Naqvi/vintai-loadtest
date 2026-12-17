// Shot 5: live room (custom, no shot card; see SPEC).
// The buyer's watch page (real capture, AI card hidden for now) drifts in from
// a slight side angle and pushes into the camera feed. The feed itself is the
// supplier's camera photo, re-laid over the video rect with a slow handheld
// sway so the "live" frame never reads as a still. The LIVE badge pulses, and
// the watching count ticks up as buyers join.
import React from 'react'
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { PageCam2D, type CamKey2D } from '../fx/PageCam2D'
import { C, MONO } from '../theme'
import layout from '../live-layout.json'

export const LIVE_DURATION = 120

const W = layout.watch
const V = W.video
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

const KEYS: CamKey2D[] = [
  { frame: 0, cx: 960, cy: 470, zoom: 1.14, rotX: 0, rotY: -8, rotZ: 0, persp: 1600 },
  { frame: 70, cx: 930, cy: 380, zoom: 1.48, rotX: 0, rotY: -1.5, rotZ: 0, persp: 1600 },
  { frame: LIVE_DURATION, cx: 960, cy: 372, zoom: 1.6, rotX: 0, rotY: 0, rotZ: 0, persp: 1600 },
]

// Viewers joining: frame → count (fictional demo room).
const JOINS: [number, number][] = [[0, 1], [22, 3], [41, 6], [58, 9], [79, 14], [97, 18]]

export const LiveWatch: React.FC = () => {
  const frame = useCurrentFrame()
  // handheld sway: two slow sines, deterministic
  const sx = Math.sin(frame / 23) * 4 + Math.sin(frame / 9.7) * 1.2
  const sy = Math.cos(frame / 27) * 3 + Math.sin(frame / 11.3) * 0.9
  const feedScale = 1.04 + 0.03 * (frame / LIVE_DURATION)
  const ring = (frame % 30) / 30
  const watching = JOINS.filter(([f]) => frame >= f).pop()![1]
  const bump = JOINS.some(([f]) => f > 0 && frame >= f && frame < f + 6)
    ? interpolate(frame - JOINS.filter(([f]) => frame >= f).pop()![0], [0, 2, 6], [1, 1.12, 1], clampOpt)
    : 1
  const fadeIn = interpolate(frame, [0, 8], [0, 1], { ...clampOpt, easing: Easing.out(Easing.quad) })

  return (
    <AbsoluteFill style={{ background: C.linen, opacity: fadeIn }}>
      <PageCam2D src="textures/watch-noai-full.png" pageH={W.pageH} keys={KEYS} bg={C.linen}>
        {/* live feed */}
        <div style={{ position: 'absolute', left: V.x, top: V.y, width: V.w, height: V.h, overflow: 'hidden', borderRadius: 16, background: '#EEEEEC' }}>
          <Img
            src={staticFile('textures/camera-front.jpg')}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: `translate(${sx}px, ${sy}px) scale(${feedScale})` }}
          />
          {/* watching pill (redrawn over the feed) */}
          <div
            style={{
              position: 'absolute', right: 12, top: 15, height: 18, padding: '0 7px', borderRadius: 9, display: 'flex', alignItems: 'center',
              background: 'rgba(40,40,40,0.72)', color: '#fff', fontFamily: MONO, fontSize: 11, fontWeight: 500,
              transform: `scale(${bump})`, transformOrigin: 'right center',
            }}
          >
            {watching} watching
          </div>
        </div>
        {/* LIVE badge pulse */}
        <div
          style={{
            position: 'absolute', left: W.live.x, top: W.live.y, width: W.live.w, height: W.live.h, borderRadius: W.live.h / 2,
            boxShadow: `0 0 0 ${(ring * 9).toFixed(2)}px rgba(217,45,32,${(0.35 * (1 - ring)).toFixed(3)})`,
          }}
        />
      </PageCam2D>
    </AbsoluteFill>
  )
}
