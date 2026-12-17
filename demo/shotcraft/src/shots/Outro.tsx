// Shot 10: outro-group-photo-launch (demos/outro/outro-group-photo-launch/OutroGroupPhotoLaunch.tsx).
// Kept from the demo: elements fly in from all sides with rotation (cue 4, every
// 3f, 12f flight, overshooting bezier, later cues stack on top, speed blur and
// a landing press), they recede once the wordmark presses in letter by letter
// (42 + i·1.8), the rule grows with extension lines, crane tilt 4°→0 then a slow
// push, light sweep, stage light behind the wordmark, deterministic gold dust
// and bokeh, a blurred background page, and an ease-in fade to a solid colour.
// Changed for VintAI: the cast is the film's own pieces (the leather bale card,
// the LIVE badge, the AI verification card, Buy now, the supplier's item switch
// and grading status, the new order row, one more bale), the background is the
// real /listings page, the wordmark is "Vint" + gold "AI" in Bricolage, the
// tagline is "Source better vintage, live.", and the hold is ~1.2s before the
// fade to ink.
import React from 'react'
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { PageCam2D } from '../fx/PageCam2D'
import { EASE, Grain, SpeedBlur, ramp, velocity } from '../fx/Polish'
import { C, HEADING } from '../theme'
import layout from '../live-layout.json'

export const OUTRO_DURATION = 160

const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1)
const CRANE_EASE = Easing.bezier(0.3, 0, 0.2, 1)
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
const LIVE = layout.watch.live

type FlyEl = {
  key: string; file: string; w: number; h: number; cx: number; cy: number; scale: number; rot: number
  dx: number; dy: number; radius: number; cue: number; crop?: { src: string; x: number; y: number; pageH: number }
}

const ELS: FlyEl[] = [
  { key: 'order', file: 'order-0.png', w: 1102, h: 77, cx: 960, cy: 96, scale: 0.66, rot: 0, dx: 0, dy: -140, radius: 10, cue: 4 },
  { key: 'bale', file: 'card-0.png', w: 261, h: 440, cx: 300, cy: 360, scale: 0.92, rot: -5, dx: -520, dy: 0, radius: 16, cue: 7 },
  { key: 'ai', file: 'watch-ai.png', w: 220, h: 249, cx: 1610, cy: 350, scale: 1.25, rot: 4, dx: 500, dy: 0, radius: 12, cue: 10 },
  { key: 'switch', file: 'present-switch.png', w: 340, h: 385, cx: 1560, cy: 830, scale: 0.72, rot: -3, dx: 450, dy: 260, radius: 16, cue: 13 },
  { key: 'knit', file: 'card-3.png', w: 261, h: 440, cx: 330, cy: 860, scale: 0.68, rot: 3, dx: -420, dy: 300, radius: 16, cue: 16 },
  { key: 'buy', file: 'watch-buy.png', w: 188, h: 49, cx: 820, cy: 975, scale: 1.45, rot: 2, dx: 0, dy: 320, radius: 25, cue: 19 },
  { key: 'live', file: '', w: LIVE.w, h: LIVE.h, cx: 690, cy: 230, scale: 2.4, rot: -4, dx: 0, dy: -260, radius: 12, cue: 22, crop: { src: 'textures/watch-full.png', x: LIVE.x, y: LIVE.y, pageH: layout.watch.pageH } },
  { key: 'grading', file: 'present-grading.png', w: 340, h: 108, cx: 1240, cy: 205, scale: 0.85, rot: 2.5, dx: 360, dy: -200, radius: 12, cue: 25 },
]

const DUST = Array.from({ length: 20 }, (_, i) => ({
  x: (i * 439 + 137) % 1920, y0: (i * 613 + 271) % 1080, rise: 0.3 + (i % 5) * 0.11, swayAmp: 9 + (i % 4) * 5,
  swayFreq: 0.022 + (i % 3) * 0.008, phase: (i * 0.83) % (Math.PI * 2), size: 2.4 + (i % 3) * 0.9, opacity: 0.35 + ((i * 7) % 5) * 0.09,
}))
const BOKEH = Array.from({ length: 6 }, (_, i) => ({
  x: (i * 701 + 260) % 1920, y0: (i * 389 + 640) % 1080, rise: 0.55 + (i % 3) * 0.2, size: 14 + (i % 3) * 7, opacity: 0.1 + (i % 2) * 0.06,
}))
const GLYPHS = [...'Vint'].map((ch) => ({ ch, gold: false })).concat([...'AI'].map((ch) => ({ ch, gold: true })))

export const Outro: React.FC = () => {
  const frame = useCurrentFrame()
  const duration = OUTRO_DURATION
  const blur = interpolate(frame, [0, 24], [0, 14], { ...clampOpt, easing: Easing.bezier(0.4, 0, 0.4, 1) })
  const rule = interpolate(frame, [58, 70], [0, 1], { ...clampOpt, easing: Easing.bezier(0.3, 0, 0.2, 1) })
  const tag = ramp(frame, 68, 12, EASE.out)
  const fadeOut = 1 - ramp(frame, duration - 12, 11, EASE.exit)
  const recede = interpolate(frame, [42, 50], [0, 1], clampOpt)
  const craneT = interpolate(frame, [0, 40], [0, 1], { ...clampOpt, easing: CRANE_EASE })
  const pushT = ramp(frame, 36, duration - 36, EASE.smooth)
  const camScale = 1.06 - 0.06 * craneT + 0.035 * pushT
  const camTilt = 4 * (1 - craneT)
  const sweepX = interpolate(frame, [2, 14], [-700, 2020], { ...clampOpt, easing: Easing.bezier(0.4, 0, 0.6, 1) })
  const sweepOpacity = interpolate(frame, [2, 5, 11, 14], [0, 0.12, 0.12, 0], clampOpt)
  const stageLight = interpolate(frame, [42, 50, 58], [0, 0.6, 0.38], clampOpt)
  const vignette = interpolate(frame, [42, 54], [0, 0.1], clampOpt)
  const ruleExt = interpolate(frame, [58, 66], [0, 1], { ...clampOpt, easing: Easing.bezier(0.3, 0, 0.2, 1) })
  const ruleExtFade = interpolate(frame, [66, 72], [1, 0], clampOpt)
  const wordSpacing = interpolate(frame, [62, 66], [-0.045, -0.03], { ...clampOpt, easing: Easing.bezier(0.3, 0, 0.2, 1) })

  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <AbsoluteFill style={{ opacity: fadeOut }}>
        <AbsoluteFill style={{ transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`, transformOrigin: '50% 45%' }}>
          <PageCam2D src="textures/listings-14x.png" pageH={layout.listings.pageH} keys={[{ frame: 0, cx: 960, cy: 760, zoom: 0.75 }]} blur={blur} bg={C.white} />
          <AbsoluteFill style={{ background: 'radial-gradient(1200px 800px at 50% 48%, rgba(246,246,242,0.86), rgba(246,246,242,0.6) 60%, rgba(246,246,242,0.4))' }} />

          <AbsoluteFill>
            {ELS.map((el) => {
              if (frame < el.cue) return null
              const t = interpolate(frame, [el.cue, el.cue + 12], [0, 1], { ...clampOpt, easing: FLY_EASE })
              const opacity = interpolate(frame, [el.cue, el.cue + 3], [0, 1], clampOpt)
              const x = el.dx * (1 - t)
              const y = el.dy * (1 - t)
              const rot = el.rot * (2 - t)
              const scale = el.scale * (1.12 - 0.12 * t)
              const air = Math.max(0, 1 - t)
              const shadow = air > 0.01
                ? `0 ${10 + 26 * air}px ${24 + 46 * air}px rgba(19,32,26,${0.16 + 0.1 * air}), 0 2px 6px rgba(19,32,26,.08)`
                : '0 10px 24px rgba(19,32,26,.16), 0 2px 6px rgba(19,32,26,.08)'
              const posAt = (fr: number) => {
                const tt = interpolate(fr, [el.cue, el.cue + 12], [0, 1], { ...clampOpt, easing: FLY_EASE })
                return [el.dx * (1 - tt), el.dy * (1 - tt)]
              }
              const vx = velocity((fr) => posAt(fr)[0], frame)
              const vy = velocity((fr) => posAt(fr)[1], frame)
              const land = interpolate(frame, [el.cue + 9, el.cue + 12, el.cue + 16], [0, 1, 0], clampOpt)
              const crop = el.crop
                ? { background: `#fff url(${staticFile(el.crop.src)}) -${el.crop.x}px -${el.crop.y}px / 1920px ${el.crop.pageH}px no-repeat` }
                : null
              return (
                <SpeedBlur key={el.key} vx={vx} vy={vy} amount={0.3} max={22}>
                  <div
                    style={{
                      position: 'absolute', left: el.cx - el.w / 2, top: el.cy - el.h / 2, width: el.w, height: el.h,
                      transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale * (1 - 0.015 * land)})`,
                      borderRadius: el.radius, overflow: 'hidden', background: C.white,
                      boxShadow: land > 0.01 ? `0 ${10 - 5 * land}px ${24 - 12 * land}px rgba(19,32,26,${0.16 + 0.06 * land}), 0 2px 6px rgba(19,32,26,${0.08 + 0.06 * land})` : shadow,
                      opacity: opacity * (1 - 0.12 * recede), filter: `saturate(${1 - 0.08 * recede})`, ...crop,
                    }}
                  >
                    {el.crop ? null : <Img src={staticFile(`textures/${el.file}`)} style={{ position: 'absolute', inset: 0, width: el.w, height: el.h, display: 'block' }} />}
                  </div>
                </SpeedBlur>
              )
            })}
          </AbsoluteFill>
        </AbsoluteFill>

        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          {DUST.map((d, i) => {
            const y = (((d.y0 - frame * d.rise) % 1080) + 1080) % 1080
            const x = d.x + Math.sin(frame * d.swayFreq + d.phase) * d.swayAmp
            const twinkle = 0.7 + 0.3 * Math.sin(frame * 0.21 + d.phase * 3)
            return (
              <div key={i} style={{
                position: 'absolute', left: x, top: y, width: d.size, height: d.size, borderRadius: '50%', background: '#DDB65A', opacity: d.opacity * twinkle,
                boxShadow: `0 0 ${d.size * 2.5}px ${d.size * 0.6}px rgba(230,196,110,0.6)`,
              }} />
            )
          })}
          {BOKEH.map((b, i) => {
            const y = (((b.y0 - frame * b.rise) % 1180) + 1180) % 1180 - 50
            return (
              <div key={`b${i}`} style={{
                position: 'absolute', left: b.x, top: y, width: b.size, height: b.size, borderRadius: '50%', opacity: b.opacity, filter: 'blur(2px)',
                background: 'radial-gradient(circle, rgba(236,206,130,0.9) 0%, rgba(236,206,130,0.35) 55%, rgba(236,206,130,0) 72%)',
              }} />
            )
          })}
        </AbsoluteFill>

        {sweepOpacity > 0 ? (
          <AbsoluteFill style={{ mixBlendMode: 'overlay' }}>
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: sweepX - 300, width: 600, opacity: sweepOpacity, background: 'linear-gradient(90deg, rgba(255,244,224,0), rgba(255,244,224,1) 50%, rgba(255,244,224,0))' }} />
          </AbsoluteFill>
        ) : null}
        {stageLight > 0 ? (
          <AbsoluteFill style={{ opacity: stageLight, background: 'radial-gradient(720px 380px at 960px 500px, rgba(255,252,242,0.97), rgba(255,252,242,0.4) 55%, rgba(255,252,242,0) 75%)' }} />
        ) : null}
        {vignette > 0 ? (
          <AbsoluteFill style={{ opacity: vignette, background: 'radial-gradient(1400px 900px at 50% 50%, rgba(19,32,26,0) 55%, rgba(19,32,26,0.7) 100%)' }} />
        ) : null}

        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ textAlign: 'center', marginTop: -20 }}>
            <div style={{
              fontFamily: HEADING, fontSize: 176, fontWeight: 800, lineHeight: 1.05, color: C.ink, letterSpacing: `${wordSpacing}em`,
              display: 'flex', justifyContent: 'center', textShadow: '0 1px 0 rgba(255,255,255,0.75), 0 14px 36px rgba(19,32,26,0.14)',
            }}>
              {GLYPHS.map((g, i) => {
                const delay = Math.round(42 + i * 1.8)
                const t = interpolate(frame, [delay, delay + 8], [0, 1], { ...clampOpt, easing: Easing.bezier(0.2, 0.75, 0.3, 1) })
                return (
                  <span key={i} style={{
                    opacity: t, transform: `translateY(${(1 - t) * 28}px) scale(${1.35 - 0.35 * t})`, filter: t < 0.995 ? `blur(${(1 - t) * 8}px)` : undefined,
                    display: 'inline-block', color: g.gold ? C.goldInk : undefined,
                  }}>
                    {g.ch}
                  </span>
                )
              })}
            </div>
            <div style={{ position: 'relative', height: 6, width: 260, margin: '30px auto 0' }}>
              <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: C.gold, transform: `scaleX(${rule})` }} />
              {ruleExt > 0 && ruleExtFade > 0 ? (
                <>
                  <div style={{ position: 'absolute', top: 2.5, height: 1, right: '100%', width: 190 * ruleExt, background: C.gold, opacity: ruleExtFade }} />
                  <div style={{ position: 'absolute', top: 2.5, height: 1, left: '100%', width: 190 * ruleExt, background: C.gold, opacity: ruleExtFade }} />
                </>
              ) : null}
            </div>
            <div style={{ fontFamily: HEADING, fontSize: 52, fontWeight: 600, letterSpacing: '-0.02em', color: C.ink2, marginTop: 28, opacity: tag, transform: `translateY(${(1 - tag) * 6}px)` }}>
              Source better vintage, <span style={{ color: C.live }}>live.</span>
            </div>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.04} />
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
