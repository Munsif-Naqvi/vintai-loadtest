// Shot 9: row-embed (demos/ui-entrance/row-embed/RowEmbed.tsx).
// Kept from the demo: rows drop from the air into their slots (perspective
// translateY(−120·air) + rotateX(16°·air), accelerating fall, press settle),
// vertical motion blur from velocity, dashed slot hints on the page colour,
// tightening contact shadows, the accent seam on touchdown, slow tilt-down push.
// Changed for VintAI: the supplier's real Orders page (6 rows), cues re-timed
// for six rows (12 → 47, gaps 9 → 5), VintAI gold for the seam, and the first
// row, the leather bale just bought, gets a gold pulse in the hold so the
// order visibly "arrives" with the supplier.
import React from 'react'
import { AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { PageCam2D, type CamKey2D } from '../fx/PageCam2D'
import { EASE, ramp } from '../fx/Polish'
import { C } from '../theme'
import layout from '../live-layout.json'

export const ORDERS_DURATION = 90

const O = layout.orders
const rows = O.rows
const PAGE_BG = '#FFFFFF'
const SRC = staticFile('textures/orders-full.png')

const CAM: CamKey2D[] = [
  { frame: 0, cx: 960, cy: 410, zoom: 1.3 },
  { frame: ORDERS_DURATION, cx: 960, cy: 452, zoom: 1.42 },
]
const CUES = [12, 21, 29, 36, 42, 47]
const FLY = 12
const FLY_EASE = Easing.bezier(0.5, 0, 0.8, 0.75)
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
const airOf = (frame: number, cue: number) => 1 - interpolate(frame, [cue, cue + FLY], [0, 1], { ...clamp, easing: FLY_EASE })
const PULSE = 64
// Drop height: the demo's 120px is more than a row pitch (77px) here, so a falling
// row covered the row that had just landed. 34px keeps each row inside its own lane.
const DROP = 34

export const OrdersEmbed: React.FC = () => {
  const frame = useCurrentFrame()
  const pulse = ramp(frame, PULSE, 8, EASE.out) * (1 - ramp(frame, PULSE + 12, 14, EASE.out))

  return (
    <AbsoluteFill style={{ background: PAGE_BG, opacity: 1 }}>
      <PageCam2D src="textures/orders-full.png" pageH={O.pageH} keys={CAM} bg={PAGE_BG}>
        {rows.map((r, i) => {
          const cue = CUES[i]
          const land = cue + FLY
          const patchOpacity = interpolate(frame, [land, land + 2], [1, 0], clamp)
          const slotHint = interpolate(frame, [cue - 6, cue + 4], [0.55, 1], clamp)

          let flyer: React.ReactNode = null
          let contact: React.ReactNode = null
          if (frame >= cue && frame < land + 4) {
            const air = airOf(frame, cue)
            const p = 1 - air
            const appear = interpolate(frame, [cue, cue + 3], [0, 1], clamp)
            const scale = frame < land ? 1.06 - 0.065 * p : interpolate(frame, [land, land + 4], [0.995, 1], { ...clamp, easing: Easing.out(Easing.quad) })
            const vy = DROP * (airOf(frame - 0.5, cue) - airOf(frame + 0.5, cue))
            const mb = frame < land ? Math.min(3.2, vy * 0.22) : 0
            flyer = (
              <div
                style={{
                  position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, opacity: appear, zIndex: 3,
                  transform: `perspective(900px) translateY(${(-DROP * air).toFixed(2)}px) rotateX(${(10 * air).toFixed(3)}deg) scale(${scale.toFixed(4)})`,
                  filter: mb > 0.25 ? `url(#row-mb-${i})` : undefined,
                }}
              >
                {mb > 0.25 && (
                  <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
                    <filter id={`row-mb-${i}`} x="-5%" y="-30%" width="110%" height="160%">
                      <feGaussianBlur stdDeviation={`0 ${mb.toFixed(2)}`} />
                    </filter>
                  </svg>
                )}
                <div
                  style={{
                    position: 'absolute', inset: 0, borderRadius: 8, overflow: 'hidden', backgroundColor: '#fff',
                    backgroundImage: `url(${SRC})`, backgroundSize: `1920px ${O.pageH}px`, backgroundPosition: `-${r.x}px -${r.y}px`,
                    boxShadow:
                      `inset 0 1px 0 rgba(255,255,255,${(0.9 * air).toFixed(3)}), ` +
                      `0 0 0 1px rgba(19,32,26,${(0.07 * air).toFixed(3)}), ` +
                      `0 ${(34 * air).toFixed(1)}px ${(64 * air).toFixed(1)}px -${(10 * air).toFixed(1)}px rgba(19,32,26,${(0.22 * air).toFixed(3)}), ` +
                      `0 ${(6 * air).toFixed(1)}px ${(14 * air).toFixed(1)}px rgba(19,32,26,${(0.1 * air).toFixed(3)})`,
                  }}
                />
              </div>
            )
            const near = interpolate(air, [0, 0.5], [1, 0], clamp)
            const contactOp = frame < land ? near * 0.5 : interpolate(frame, [land, land + 3], [0.5, 0], clamp)
            contact = (
              <div style={{
                position: 'absolute', left: r.x + 10, top: r.y + 6, width: r.w - 20, height: r.h - 6, borderRadius: 10, zIndex: 2,
                boxShadow: `0 ${(2 + 6 * air).toFixed(1)}px ${(6 + 18 * air).toFixed(1)}px rgba(19,32,26,${(0.2 * contactOp).toFixed(3)})`,
              }} />
            )
          }

          let seam: React.ReactNode = null
          if (frame >= land && frame < land + 8) {
            const spread = interpolate(frame, [land, land + 5], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) })
            const seamOpacity = interpolate(frame, [land, land + 2, land + 8], [1, 1, 0], clamp)
            const seamW = r.w * spread
            seam = (
              <div style={{
                position: 'absolute', left: r.x + (r.w - seamW) / 2, top: r.y + r.h - 2, width: seamW, height: 2, borderRadius: 1, zIndex: 4,
                background: `linear-gradient(90deg, rgba(212,164,58,0) 0%, ${C.gold} 18%, #E6BC57 50%, ${C.gold} 82%, rgba(212,164,58,0) 100%)`,
                boxShadow: '0 0 7px rgba(212,164,58,0.45)', opacity: seamOpacity,
              }} />
            )
          }

          return (
            <React.Fragment key={i}>
              {patchOpacity > 0 ? (
                <div style={{ position: 'absolute', left: r.x, top: r.y + 1, width: r.w, height: r.h - 1, background: PAGE_BG, opacity: patchOpacity, zIndex: 1 }}>
                  <div style={{
                    position: 'absolute', left: 12, top: 8, right: 12, bottom: 8, borderRadius: 8, opacity: slotHint,
                    border: '1px dashed rgba(19,32,26,0.16)', boxSizing: 'border-box', background: 'rgba(19,32,26,0.015)',
                  }} />
                </div>
              ) : null}
              {contact}
              {flyer}
              {seam}
            </React.Fragment>
          )
        })}
        {/* the new order (just bought) — gold pulse */}
        {pulse > 0.005 && (
          <div style={{
            position: 'absolute', left: rows[0].x, top: rows[0].y, width: rows[0].w, height: rows[0].h, zIndex: 5, borderRadius: '16px 16px 0 0',
            background: `rgba(212,164,58,${(0.1 * pulse).toFixed(3)})`, boxShadow: `inset 0 0 0 2px rgba(212,164,58,${(0.7 * pulse).toFixed(3)})`,
          }} />
        )}
      </PageCam2D>
    </AbsoluteFill>
  )
}
