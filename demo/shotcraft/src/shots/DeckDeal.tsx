// Shot 3: deck-deal-flyin (demos/ui-entrance/deck-deal-flyin/DeckDealFlyin.tsx).
// Kept from the demo: the beats (orbit 0–28, anticipation 26–36, hard-accelerating
// deal from 36, light-up 34–64, chase + rise 62–108, title 100–126, hold to 150),
// the Hermite camera spline, the dive / settle / press per card, flight ghosts,
// the lamp hole on the board and the far-end depth fog.
// Changed for VintAI: the table is dark forest felt instead of graphite, the
// board is the real /listings page with its 18 real bale cards (2x cutouts), so
// no paper extension is needed; the cue curve is re-solved for 18 cards (last
// lands ~f98); title and counter carry the VintAI copy in Bricolage / Geist Mono.
import React from 'react'
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { EASE, ramp } from '../fx/Polish'
import { TextReveal, alpha } from '../fx/Look'
import { BODY, C, HEADING, MONO } from '../theme'
import layout from '../live-layout.json'

export const DEAL_DURATION = 150

const cards = layout.listings.cards
const PAGE_H = layout.listings.pageH
const BOARD = { x: 352, w: 1216 }
const BOARD_H = PAGE_H
const CARD_W = 261
const CARD_H = 440

const PILE = { x: 1626, y: 300 }
const N_CARDS = cards.length // 18
const DEAL_START = 36
const ACCEL = 0.0458 // 4f → ~2.4f between cards; last cue ≈ f90
const STACK_STEP = 3
const PILE_CX = PILE.x + CARD_W / 2
const PILE_CY = PILE.y + CARD_H / 2

const grid = cards
  .map((c, i) => ({ file: `card-${i}.png`, x: c.x, y: c.y, w: c.w, h: c.h }))
  .sort((a, b) => a.y - b.y || a.x - b.x)
  .map((c, k) => ({
    ...c,
    cue: DEAL_START + 4 * k - ACCEL * k * (k - 1),
    px: PILE.x + (((k * 7) % 9) - 4) * 2,
    py: PILE.y + (((k * 5) % 7) - 3) * 2,
    protZ: ((k * 11) % 7) - 3,
    pz: (N_CARDS - k) * STACK_STEP,
  }))

const HOVER_H = 40
const SETTLE_EASE = Easing.bezier(0.3, 0, 0.25, 1.15)
const DIVE_EASE = Easing.bezier(0.3, 0, 0.2, 1)
const ANTICIPATE = { from: 26, to: 36, pileDown: 48, topPull: 30 }

type Cam = { cx: number; cy: number; zoom: number; rotX: number; rotY: number; rotZ: number; persp: number; sx: number }
type Key = Cam & { frame: number }
const ANCHORS: Key[] = [
  { frame: 0, cx: PILE_CX - 40, cy: PILE_CY + 60, zoom: 1.8, rotX: 48, rotY: -30, rotZ: 9, persp: 1100, sx: 0 },
  { frame: 30, cx: PILE_CX + 10, cy: PILE_CY + 40, zoom: 1.7, rotX: 42, rotY: 24, rotZ: -6, persp: 1100, sx: 0 },
  { frame: 62, cx: 1060, cy: 700, zoom: 0.82, rotX: 22, rotY: 0, rotZ: 2, persp: 1700, sx: 0 },
  { frame: 86, cx: 990, cy: 1200, zoom: 0.62, rotX: 36, rotY: -4, rotZ: -10, persp: 2400, sx: 200 },
  { frame: 110, cx: 960, cy: 1480, zoom: 0.56, rotX: 50, rotY: -6, rotZ: -24, persp: 3000, sx: 450 },
  { frame: 150, cx: 960, cy: 1490, zoom: 0.57, rotX: 50, rotY: -6, rotZ: -24, persp: 3000, sx: 450 },
]
const PARAMS: (keyof Cam)[] = ['cx', 'cy', 'zoom', 'rotX', 'rotY', 'rotZ', 'persp', 'sx']
const hermite = (xs: number[], ys: number[]) => {
  const n = xs.length
  const d = xs.slice(0, -1).map((x, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - x))
  const m = xs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2))
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b
    if (h > 9) { const k = 3 / Math.sqrt(h); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i] }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0]
    if (x >= xs[n - 1]) return ys[n - 1]
    let i = 0
    while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = (x - xs[i]) / h
    const t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
  }
}
const CURVES = Object.fromEntries(PARAMS.map((p) => [p, hermite(ANCHORS.map((k) => k.frame), ANCHORS.map((k) => k[p]))])) as Record<keyof Cam, (x: number) => number>
const camAt = (f: number): Cam => Object.fromEntries(PARAMS.map((p) => [p, CURVES[p](f)])) as Cam

// Felt tabletop: deterministic feTurbulence, fine isotropic nap.
const FELT_TILE = (() => {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512'>` +
    `<filter id='b' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='0.55' numOctaves='2' seed='7' stitchTiles='stitch'/>` +
    `<feColorMatrix type='matrix' values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.3 0.3 0.3 0 -0.42'/>` +
    `</filter><rect width='100%' height='100%' filter='url(#b)'/></svg>`
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`
})()

const T = 4000
const SHADE = 'rgba(9,16,12,0.88)'
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

export const DeckDeal: React.FC = () => {
  const frame = useCurrentFrame()
  const cam = camAt(frame)

  const lightUp = interpolate(frame, [34, 64], [0, 1], { ...clampOpt, easing: Easing.bezier(0.5, 0, 0.6, 1) })
  const holeR = 3400 * lightUp
  const feather = 600 + 900 * lightUp
  const fog = ramp(frame, 80, 34, EASE.smooth)
  const antT = interpolate(frame, [ANTICIPATE.from, ANTICIPATE.to], [0, 1], { ...clampOpt, easing: Easing.out(Easing.quad) })

  const landed = grid.filter((c) => frame >= c.cue + 8).length
  const statIn = ramp(frame, 88, 12, EASE.out)

  const tableBg = [
    `radial-gradient(${1100 + 1400 * lightUp}px ${800 + 1500 * lightUp}px at ${T + PILE_CX - 600 * lightUp}px ${T + PILE_CY + 800 * lightUp}px, rgba(244,236,214,${0.16 - 0.06 * lightUp}), rgba(220,212,190,0.04) 45%, transparent 70%)`,
    `${FELT_TILE} 0 0 / 512px 512px repeat`,
    'linear-gradient(115deg, #0E1A14 0%, #15271D 30%, #0F1D16 56%, #142419 80%, #0B1510 100%)',
  ].join(', ')

  const persp = cam.persp * cam.zoom

  return (
    <AbsoluteFill style={{ background: '#0A130E', fontFamily: BODY, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translateX(${cam.sx.toFixed(2)}px)` }}>
        <div style={{ position: 'absolute', inset: 0, perspective: `${persp.toFixed(2)}px`, perspectiveOrigin: '960px 540px' }}>
          <div
            style={{
              position: 'absolute', width: 1920, height: BOARD_H, zoom: cam.zoom,
              transform: `translate(${(960 / cam.zoom - cam.cx).toFixed(3)}px, ${(540 / cam.zoom - cam.cy).toFixed(3)}px) rotateY(${cam.rotY.toFixed(3)}deg) rotateX(${cam.rotX.toFixed(3)}deg) rotateZ(${cam.rotZ.toFixed(3)}deg)`,
              transformOrigin: `${cam.cx.toFixed(2)}px ${cam.cy.toFixed(2)}px`,
              transformStyle: 'preserve-3d',
            }}
          >
            <div
              style={{
                position: 'absolute', left: -T, top: -T, width: 1920 + 2 * T, height: BOARD_H + 2 * T, background: tableBg,
                WebkitMaskImage: `radial-gradient(ellipse 2600px 3200px at ${T + 960}px ${T + BOARD_H / 2}px, #000 40%, transparent 100%)`,
                maskImage: `radial-gradient(ellipse 2600px 3200px at ${T + 960}px ${T + BOARD_H / 2}px, #000 40%, transparent 100%)`,
              }}
            />

            <div
              style={{
                position: 'absolute', left: BOARD.x, top: 0, width: BOARD.w, height: BOARD_H, overflow: 'hidden', borderRadius: 18,
                background: C.white,
                boxShadow: '0 0 0 1px rgba(255,255,255,0.08), 0 60px 160px rgba(0,0,0,0.7), 0 12px 40px rgba(0,0,0,0.5)',
              }}
            >
              <Img src={staticFile('textures/listings-empty-14x.png')} style={{ position: 'absolute', left: -BOARD.x, top: 0, width: 1920, height: PAGE_H }} />
              {lightUp < 1 && (
                <div
                  style={{
                    position: 'absolute', inset: 0, background: SHADE,
                    WebkitMaskImage: lightUp > 0 ? `radial-gradient(circle at ${PILE_CX - BOARD.x}px ${PILE_CY}px, transparent ${holeR.toFixed(0)}px, #000 ${(holeR + feather).toFixed(0)}px)` : undefined,
                    maskImage: lightUp > 0 ? `radial-gradient(circle at ${PILE_CX - BOARD.x}px ${PILE_CY}px, transparent ${holeR.toFixed(0)}px, #000 ${(holeR + feather).toFixed(0)}px)` : undefined,
                  }}
                />
              )}
            </div>

            {grid.map((c, i) => {
              const { cue } = c
              const diveT = interpolate(frame, [cue, cue + 8], [0, 1], { ...clampOpt, easing: DIVE_EASE })
              const settleT = interpolate(frame, [cue + 8, cue + 12], [0, 1], { ...clampOpt, easing: SETTLE_EASE })
              const dx = (c.px - c.x) * (1 - diveT)
              const dy = (c.py - c.y) * (1 - diveT)
              const rotFlight = c.protZ * (1 - diveT)
              const arc = Math.sin(diveT * Math.PI) * 110
              const zDive = interpolate(diveT, [0, 1], [c.pz, HOVER_H]) + arc
              const z = frame < cue ? c.pz : zDive * (1 - settleT)
              const dealScale = 1 + Math.sin(diveT * Math.PI) * 0.06
              const press = interpolate(frame, [cue + 10, cue + 11, cue + 12], [1, 0.996, 1], clampOpt)
              const scale = dealScale * press
              const isLanded = frame >= cue + 12
              const inPile = frame < cue
              const antDy = inPile ? ANTICIPATE.pileDown * antT * (frame < ANTICIPATE.to + 2 ? 1 : 0) : 0
              const antPull = i === 0 && inPile ? ANTICIPATE.topPull * antT : 0
              const transform = isLanded
                ? 'translate3d(0px, 0px, 0px)'
                : inPile
                  ? `translate3d(${c.px - c.x - antPull}px, ${c.py - c.y + antDy}px, ${c.pz}px) rotateZ(${c.protZ}deg)`
                  : `translate3d(${dx}px, ${dy}px, ${z}px) rotateZ(${rotFlight}deg) scale(${scale})`
              const shadowLag = interpolate(frame, [cue + 8, cue + 15], [0, 1], { ...clampOpt, easing: EASE.out })
              const shadow = isLanded
                ? `0 ${(2 + 14 * (1 - shadowLag)).toFixed(1)}px ${(6 + 30 * (1 - shadowLag)).toFixed(1)}px rgba(20,32,26,${(0.08 + 0.12 * (1 - shadowLag)).toFixed(3)})`
                : inPile
                  ? i === N_CARDS - 1
                    ? '0 1px 3px rgba(0,0,0,.4), 0 26px 60px rgba(0,0,0,0.75)'
                    : '0 1px 2px rgba(0,0,0,.35)'
                  : `0 ${36 - 24 * settleT}px ${70 - 50 * settleT}px rgba(0,0,0,${(0.45 - 0.25 * settleT).toFixed(3)})`
              const showGhost = diveT > 0.02 && diveT < 0.98
              const gx = (c.px - c.x) * 0.06
              const gy = (c.py - c.y) * 0.06
              const dist = Math.hypot(c.x + c.w / 2 - PILE_CX, c.y + c.h / 2 - PILE_CY)
              const dark = Math.min(1, Math.max(0, (dist - holeR) / feather)) * 0.88 * (lightUp < 1 ? 1 : 0)
              const pileShade = inPile ? 0.08 * (1 - lightUp) : diveT > 0.6 ? dark * Math.min(1, (diveT - 0.6) / 0.4) : 0
              return (
                <div key={c.file} style={{ transformStyle: 'preserve-3d' }}>
                  {showGhost ? (
                    <div
                      style={{
                        position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h,
                        transform: `translate3d(${dx + gx}px, ${dy + gy}px, ${z}px) rotateZ(${rotFlight}deg) scale(${scale})`,
                        opacity: 0.28 * (1 - diveT), filter: 'blur(7px)', borderRadius: 16, overflow: 'hidden',
                      }}
                    >
                      <Img src={staticFile(`textures/${c.file}`)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
                    </div>
                  ) : null}
                  <div style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, transform, boxShadow: shadow, borderRadius: 16, overflow: 'hidden' }}>
                    <Img src={staticFile(`textures/${c.file}`)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
                    {pileShade > 0.005 && <div style={{ position: 'absolute', inset: 0, background: `rgba(9,16,12,${pileShade.toFixed(3)})` }} />}
                  </div>
                </div>
              )
            })}

            {fog > 0 && (
              <div
                style={{
                  position: 'absolute', left: BOARD.x - 2, top: -2, width: BOARD.w + 4, height: BOARD_H + 4, pointerEvents: 'none', borderRadius: 18,
                  transform: 'translateZ(1px)',
                  background: `linear-gradient(180deg, rgba(10,19,14,${(0.6 * fog).toFixed(3)}) 0%, rgba(10,19,14,${(0.28 * fog).toFixed(3)}) 35%, rgba(10,19,14,0) 70%)`,
                }}
              />
            )}
          </div>
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{ pointerEvents: 'none', background: `radial-gradient(ellipse 75% 75% at 58% 46%, transparent 45%, ${alpha('#040806', 0.6)} 100%)` }} />

      <div style={{ position: 'absolute', left: 120, top: 664, color: C.linen }}>
        <div style={{ fontFamily: HEADING, fontSize: 100, fontWeight: 800, lineHeight: 1.04, letterSpacing: '-0.035em' }}>
          <TextReveal text="Bales from verified" by="word" variant="rise" start={100} each={16} gap={4} />
        </div>
        <div style={{ fontFamily: HEADING, fontSize: 100, fontWeight: 600, lineHeight: 1.04, letterSpacing: '-0.035em', color: C.gold, marginTop: 4 }}>
          <TextReveal text="UK suppliers." by="word" variant="rise" start={110} each={16} gap={4} />
        </div>
      </div>
      <div
        style={{
          position: 'absolute', left: 124, top: 606, display: 'flex', alignItems: 'center', gap: 14, opacity: statIn,
          fontFamily: MONO, fontSize: 32, fontWeight: 500, letterSpacing: '0.14em', color: alpha(C.linen, 0.72),
        }}
      >
        <span style={{ width: 12, height: 12, borderRadius: 6, background: C.gold }} />
        <span style={{ color: C.linen, fontVariantNumeric: 'tabular-nums', minWidth: '2.2ch' }}>{String(landed).padStart(2, '0')}</span>
        BALES · 5 SUPPLIERS
      </div>
    </AbsoluteFill>
  )
}
