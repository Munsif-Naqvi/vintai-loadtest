import React from 'react'
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { ASPECT, type Box, type Shot, type View } from './shots'
import { BODY, C, HEADING } from './theme'

const ease = Easing.bezier(0.65, 0, 0.35, 1)

// Soft colour washes as gradients (no CSS blur, which glitches when rendered).
export function Backdrop({ dark = false }: { dark?: boolean }) {
  const frame = useCurrentFrame()
  const drift = Math.sin(frame / 90) * 4
  const base = dark ? C.greenDeep : C.cream
  const a = dark ? 'rgba(212,164,58,0.16)' : 'rgba(30,77,54,0.09)'
  const b = dark ? 'rgba(255,255,255,0.05)' : 'rgba(212,164,58,0.14)'
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${10 + drift}% 0%, ${a}, transparent 55%), radial-gradient(circle at ${90 - drift}% 100%, ${b}, transparent 55%), ${base}`,
      }}
    />
  )
}

// Moves through views evenly over the scene, easing between each pair.
export function useView(views: View[], duration: number, hold = 0.18): View {
  const frame = useCurrentFrame()
  if (views.length === 1) return views[0]
  const segments = views.length - 1
  const t = Math.min(1, Math.max(0, frame / Math.max(1, duration - 1)))
  const seg = Math.min(segments - 1, Math.floor(t * segments))
  const local = t * segments - seg
  // Pause briefly at each stop so the eye can land.
  const p = ease(interpolate(local, [hold / 2, 1 - hold / 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))
  const a = views[seg]
  const b = views[seg + 1]
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, w: a.w + (b.w - a.w) * p }
}

export function BrowserFrame({
  shot,
  view,
  width,
  url,
  highlight,
  highlightFrom = 20,
  clickBox,
  clickAt = 0,
  afterShot,
  swapAt = 0,
}: {
  shot: Shot
  view: View
  width: number
  url: string
  highlight?: Box
  highlightFrom?: number
  clickBox?: Box
  clickAt?: number
  // The page after the click (or after a moment): swapped in quickly at swapAt.
  afterShot?: Shot
  swapAt?: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const height = width * ASPECT
  const bar = Math.round(width * 0.03)
  const s = width / view.w
  const ring = spring({ frame: frame - highlightFrom, fps, config: { damping: 14, stiffness: 120 } })
  return (
    <div
      style={{
        width,
        borderRadius: 18,
        overflow: 'hidden',
        background: C.white,
        boxShadow: '0 40px 90px rgba(19,32,26,0.28), 0 8px 24px rgba(19,32,26,0.12)',
        border: '1px solid rgba(19,32,26,0.08)',
      }}
    >
      <div style={{ height: bar, background: '#f1efe9', display: 'flex', alignItems: 'center', gap: bar * 0.22, padding: `0 ${bar * 0.5}px`, borderBottom: '1px solid rgba(19,32,26,0.08)' }}>
        {['#ec6a5e', '#f4bf4f', '#61c554'].map((c) => (
          <div key={c} style={{ width: bar * 0.32, height: bar * 0.32, borderRadius: '50%', background: c }} />
        ))}
        <div
          style={{
            marginLeft: bar * 0.6,
            flex: 1,
            maxWidth: width * 0.45,
            height: bar * 0.6,
            borderRadius: bar,
            background: C.white,
            display: 'flex',
            alignItems: 'center',
            padding: `0 ${bar * 0.4}px`,
            fontFamily: BODY,
            fontSize: bar * 0.36,
            color: C.muted,
            border: '1px solid rgba(19,32,26,0.08)',
          }}
        >
          🔒&nbsp;vintai&nbsp;<span style={{ color: '#9aa39e' }}>{url}</span>
        </div>
      </div>
      <div style={{ position: 'relative', width, height, overflow: 'hidden', background: C.white }}>
        <Img
          src={staticFile(`shots/${shot.file}`)}
          style={{ position: 'absolute', left: 0, top: 0, width: shot.page.w * s, maxWidth: 'none', transform: `translate(${-view.x * s}px, ${-view.y * s}px)` }}
        />
        {afterShot && (
          <Img
            src={staticFile(`shots/${afterShot.file}`)}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: afterShot.page.w * s,
              maxWidth: 'none',
              transform: `translate(${-view.x * s}px, ${-view.y * s}px)`,
              opacity: interpolate(frame, [swapAt, swapAt + 1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
            }}
          />
        )}
        {clickBox && <Cursor box={clickBox} view={view} scale={s} at={clickAt} frameW={width} frameH={height} />}
        {highlight && (
          <div
            style={{
              position: 'absolute',
              left: (highlight.x - view.x) * s - 10,
              top: (highlight.y - view.y) * s - 10,
              width: highlight.w * s + 20,
              height: highlight.h * s + 20,
              borderRadius: 14,
              border: `4px solid ${C.amber}`,
              boxShadow: '0 0 40px rgba(212,164,58,0.45)',
              opacity: interpolate(ring, [0, 0.3, 1], [0, 1, 1]),
              transform: `scale(${interpolate(ring, [0, 1], [1.08, 1])})`,
            }}
          />
        )}
      </div>
    </div>
  )
}

export function Headline({ kicker, text, dark = false, align = 'left' }: { kicker?: string; text: string; dark?: boolean; align?: 'left' | 'center' }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const enter = spring({ frame, fps, config: { damping: 20, stiffness: 160 } })
  const kick = spring({ frame, fps, config: { damping: 20, stiffness: 160 } })
  return (
    <div style={{ textAlign: align }}>
      {kicker && (
        <div
          style={{
            display: 'inline-block',
            fontFamily: BODY,
            fontWeight: 600,
            fontSize: 24,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: dark ? C.amber : C.green,
            opacity: kick,
            transform: `translateY(${(1 - kick) * 12}px)`,
            marginBottom: 10,
          }}
        >
          {kicker}
        </div>
      )}
      <div
        style={{
          fontFamily: HEADING,
          fontWeight: 700,
          fontSize: 62,
          lineHeight: 1.08,
          letterSpacing: '-0.02em',
          color: dark ? C.white : C.ink,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 26}px)`,
        }}
      >
        {text}
      </div>
    </div>
  )
}

export function SideTag({ side, delay = 8 }: { side: 'supplier' | 'buyer'; delay?: number }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = spring({ frame: frame - delay, fps, config: { damping: 16 } })
  const isSupplier = side === 'supplier'
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 20px',
        borderRadius: 999,
        background: isSupplier ? C.green : C.ink,
        color: C.white,
        fontFamily: BODY,
        fontWeight: 600,
        fontSize: 22,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        transform: `scale(${p})`,
        boxShadow: '0 10px 24px rgba(19,32,26,0.25)',
      }}
    >
      <span style={{ width: 10, height: 10, borderRadius: '50%', background: isSupplier ? C.amber : '#7dd3a8' }} />
      {isSupplier ? 'Supplier' : 'Buyer'}
    </div>
  )
}

export function LiveDot() {
  const frame = useCurrentFrame()
  const o = 0.55 + 0.45 * Math.sin(frame / 5)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '8px 18px', borderRadius: 999, background: C.live, color: C.white, fontFamily: BODY, fontWeight: 700, fontSize: 22, letterSpacing: '0.1em' }}>
      <span style={{ width: 12, height: 12, borderRadius: '50%', background: C.white, opacity: o }} />
      LIVE
    </span>
  )
}

export function Appear({ children, delay = 0, y = 40 }: { children: React.ReactNode; delay?: number; y?: number }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = spring({ frame: frame - delay, fps, config: { damping: 18, stiffness: 90 } })
  return <div style={{ opacity: Math.min(1, p * 1.4), transform: `translateY(${(1 - p) * y}px) scale(${0.96 + 0.04 * p})` }}>{children}</div>
}

// A pointer that glides in, clicks the element (ripple) and stays on it while
// the camera zooms in. Tracks the element through camera moves.
function Cursor({ box, view, scale, at, frameW, frameH }: { box: Box; view: View; scale: number; at: number; frameW: number; frameH: number }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const tx = (box.x + box.w / 2 - view.x) * scale
  const ty = (box.y + box.h / 2 - view.y) * scale
  const travel = ease(interpolate(frame, [at - 26, at - 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))
  const sx = frameW * 0.78
  const sy = frameH * 0.92
  const x = sx + (tx - sx) * travel
  const y = sy + (ty - sy) * travel
  const appear = interpolate(frame, [at - 30, at - 22, at + 40, at + 50], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const press = frame >= at && frame < at + 6 ? 0.82 : 1
  const ripple = spring({ frame: frame - at, fps, config: { damping: 30, stiffness: 120 } })
  const size = Math.max(30, Math.min(46, frameW * 0.032))
  return (
    <>
      {frame >= at && (
        <div
          style={{
            position: 'absolute',
            left: x - 40,
            top: y - 40,
            width: 80,
            height: 80,
            borderRadius: '50%',
            border: `4px solid ${C.amber}`,
            transform: `scale(${0.3 + ripple * 1.3})`,
            opacity: 1 - ripple,
          }}
        />
      )}
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        style={{ position: 'absolute', left: x - size * 0.18, top: y - size * 0.1, opacity: appear, transform: `scale(${press})`, transformOrigin: '20% 10%', filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.35))' }}
      >
        <path d="M4 2l16 9.5-7 1.5-3.5 7z" fill={C.ink} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </>
  )
}
