// Shot 1: brand-ink-open (demos/typography/brand-ink-open/BrandInkOpen.tsx).
// Timings kept from the demo: crosshair 0→18f, glyphs from 10f every 3f over
// 12f, kicker typed at 0.7f/char from 28f, full 1 s hold, 7f lift-out at 97.
// Reskinned to VintAI: Bricolage wordmark "Vint" + gold "AI" as in the app's
// header, forest crosshair, linen ground, Geist Mono kicker.
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion'
import { C, HEADING, MONO } from '../theme'

const KICKER = 'Live wholesale vintage · UK & Europe'
const GLYPHS: { ch: string; gold: boolean }[] = [...'Vint'].map((ch) => ({ ch, gold: false })).concat([...'AI'].map((ch) => ({ ch, gold: true })))

export const BrandOpen: React.FC = () => {
  const frame = useCurrentFrame()
  const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

  const vDraw = interpolate(frame, [0, 9], [100, 0], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) })
  const hDraw = interpolate(frame, [8, 18], [100, 0], { ...clamp, easing: Easing.linear })
  const crossFade = interpolate(frame, [24, 34], [1, 0], clamp)

  const perChar = 0.7
  const kickStart = 28
  const kickChars = Math.floor(Math.max(0, frame - kickStart) / perChar)
  const kickDone = kickStart + KICKER.length * perChar
  const cursorOn = frame >= kickStart && (frame < kickDone || (frame <= 95 && Math.floor((frame - kickDone) / 2) % 2 === 0))

  // Last glyph lands at 10 + 5*3 + 12 = 37; kicker done ~53; hold to 97.
  const out = interpolate(frame, [97, 104], [0, 1], { ...clamp, easing: Easing.bezier(0.4, 0, 0.5, 1) })

  return (
    <AbsoluteFill style={{ background: `radial-gradient(1200px 700px at 50% 46%, ${C.white} 0%, ${C.linen} 70%)`, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ textAlign: 'center', opacity: 1 - out, transform: `translateY(${-out * 40}px) scale(${1 - out * 0.12})` }}>
        <svg width={64} height={64} viewBox="0 0 64 64" style={{ display: 'block', margin: '0 auto 34px', opacity: crossFade }}>
          <line x1={32} y1={2} x2={32} y2={62} stroke={C.forest} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={vDraw} />
          <line x1={2} y1={32} x2={62} y2={32} stroke={C.forest} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={hDraw} />
        </svg>

        <div style={{ fontFamily: HEADING, fontSize: 196, fontWeight: 800, color: C.ink, letterSpacing: '-0.035em', lineHeight: 1, display: 'inline-flex', alignItems: 'flex-end' }}>
          {GLYPHS.map(({ ch, gold }, i) => {
            const delay = 10 + i * 3
            const t = interpolate(frame, [delay, delay + 12], [0, 1], { ...clamp, easing: Easing.bezier(0.2, 0.7, 0.25, 1) })
            const glint = interpolate(frame, [delay + 8, delay + 12, delay + 16], [0, 1, 0], clamp)
            return (
              <span key={i} style={{ position: 'relative', display: 'inline-block', color: gold ? C.goldInk : C.ink, opacity: t, transform: `scale(${1.6 - 0.6 * t})`, transformOrigin: 'center bottom', filter: `blur(${(1 - t) * 6}px)` }}>
                {ch}
                <span style={{ position: 'absolute', left: '50%', bottom: -8, transform: 'translateX(-50%)', width: `${glint * 100}%`, height: 3, background: C.gold, opacity: glint, borderRadius: 2 }} />
              </span>
            )
          })}
        </div>

        <div style={{ fontFamily: MONO, fontSize: 34, letterSpacing: '0.12em', color: C.ink2, marginTop: 34, textTransform: 'uppercase', height: 40, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <span style={{ whiteSpace: 'pre' }}>{KICKER.slice(0, kickChars)}</span>
          <span style={{ display: 'inline-block', width: 16, height: 32, marginLeft: 6, background: C.gold, opacity: cursorOn ? 0.9 : 0 }} />
        </div>
      </div>
    </AbsoluteFill>
  )
}
