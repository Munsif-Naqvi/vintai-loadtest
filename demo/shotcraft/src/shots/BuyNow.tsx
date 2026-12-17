// Shot 8: buy (custom, no shot card; see SPEC).
// The buyer's watch page with the AI card in place. The camera settles on the
// "On screen now" panel, a cursor glides to Buy now and taps (press + ripple),
// and Available rolls 4 → 3 as the bale is taken.
import React from 'react'
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion'
import { PageCam2D, type CamKey2D } from '../fx/PageCam2D'
import { EASE, ramp } from '../fx/Polish'
import { C, HEADING, MONO } from '../theme'
import layout from '../live-layout.json'

export const BUY_DURATION = 100

const W = layout.watch
const B = W.buy
const N = W.availableNumber
const P = W.panel
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

const BX = B.x + B.w / 2
const BY = B.y + B.h / 2
const CLICK = 44

const KEYS: CamKey2D[] = [
  { frame: 0, cx: 1080, cy: 360, zoom: 1.32 },
  { frame: 40, cx: P.x + P.w / 2 - 10, cy: P.y + 236, zoom: 1.9 },
  { frame: BUY_DURATION, cx: P.x + P.w / 2 - 6, cy: P.y + 230, zoom: 1.98 },
]

const Cursor: React.FC<{ x: number; y: number; s: number }> = ({ x, y, s }) => (
  <svg width={26} height={32} viewBox="0 0 26 32" style={{ position: 'absolute', left: x - 3, top: y - 2, transform: `scale(${s})`, transformOrigin: '3px 2px', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.3))' }}>
    <path d="M3 2 L3 25 L9 19.5 L13 29 L17 27.3 L13 18 L21 18 Z" fill="#111" stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
  </svg>
)

export const BuyNow: React.FC = () => {
  const frame = useCurrentFrame()
  const move = interpolate(frame, [10, CLICK - 4], [0, 1], { ...clampOpt, easing: Easing.bezier(0.45, 0, 0.2, 1) })
  // a gentle arc in from lower left
  const cx = interpolate(move, [0, 1], [BX - 230, BX + 18])
  const cy = interpolate(move, [0, 1], [BY + 170, BY + 6]) - Math.sin(move * Math.PI) * 40
  const cursorIn = ramp(frame, 8, 6, EASE.out)
  const press = interpolate(frame, [CLICK - 2, CLICK, CLICK + 5], [1, 0.86, 1], clampOpt)
  const btnPress = interpolate(frame, [CLICK - 1, CLICK + 1, CLICK + 8], [0, 1, 0], clampOpt)
  const ripple = ramp(frame, CLICK, 16, EASE.out)
  const roll = interpolate(frame, [CLICK + 8, CLICK + 18], [0, 1], { ...clampOpt, easing: Easing.bezier(0.3, 0, 0.2, 1.2) })
  const hi = ramp(frame, CLICK + 8, 6, EASE.out) * (1 - ramp(frame, CLICK + 26, 18, EASE.out))
  const fadeIn = ramp(frame, 0, 6, EASE.out)
  const lineH = N.h

  return (
    <AbsoluteFill style={{ background: C.white, opacity: fadeIn }}>
      <PageCam2D src="textures/watch-full.png" pageH={W.pageH} keys={KEYS} bg={C.white}>
        {/* watching pill: same room as the live shot (18 joined) */}
        <div style={{ position: 'absolute', right: 1920 - (W.video.x + W.video.w) + 12, top: W.video.y + 15, height: 18, padding: '0 7px', borderRadius: 9, display: 'flex', alignItems: 'center', background: '#4B4B4B', color: '#fff', fontFamily: MONO, fontSize: 11, fontWeight: 500 }}>
          18 watching
        </div>
        {/* press shade + ripple on the button */}
        <div style={{ position: 'absolute', left: B.x, top: B.y, width: B.w, height: B.h, borderRadius: B.h / 2, overflow: 'hidden', transform: `scale(${1 - 0.03 * btnPress})` }}>
          <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${(0.18 * btnPress).toFixed(3)})` }} />
          {frame >= CLICK && (
            <div style={{
              position: 'absolute', left: BX + 18 - B.x - 120, top: BY + 6 - B.y - 120, width: 240, height: 240, borderRadius: 120,
              background: 'rgba(255,255,255,0.35)', opacity: 1 - ripple, transform: `scale(${(0.1 + 0.9 * ripple).toFixed(3)})`,
            }} />
          )}
        </div>
        {/* available 4 → 3 */}
        <div style={{ position: 'absolute', left: N.x - 8, top: N.y + 1, width: N.w + 12, height: N.h, borderRadius: 6, background: C.white, boxShadow: `0 0 0 ${(4 * hi).toFixed(2)}px ${'rgba(212,164,58,' + (0.35 * hi).toFixed(3) + ')'}` }}>
          <div style={{ position: 'absolute', right: 4, top: -1, height: lineH, overflow: 'hidden', fontFamily: HEADING, fontWeight: 700, fontSize: 21, color: C.ink, textAlign: 'right' }}>
            <div style={{ transform: `translateY(${(-roll * lineH).toFixed(2)}px)` }}>
              <div style={{ height: lineH, lineHeight: `${lineH}px` }}>4</div>
              <div style={{ height: lineH, lineHeight: `${lineH}px` }}>3</div>
            </div>
          </div>
        </div>
        <div style={{ opacity: cursorIn }}>
          <Cursor x={cx} y={cy} s={press} />
        </div>
      </PageCam2D>
    </AbsoluteFill>
  )
}
