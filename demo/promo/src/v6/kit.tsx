// Shared building blocks for the v6 shotcraft cut.
import React from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { PageCam, type CamKey } from './lib/PageCam'
import { EASE, bezier, ramp, mix, Grain, Vignette, softShadow } from './lib/Polish'
import { BODY, C, HEADING } from '../theme'
import MAN from '../../public/v6/manifest.json'

export { EASE, bezier, ramp, mix }
export type Box = { x: number; y: number; w: number; h: number }
export type Cam = { cx: number; cy: number; zoom: number; rotX?: number; rotY?: number; rotZ?: number; persp?: number }
export const PAGES = MAN.pages as Record<string, { h: number; boxes: Record<string, Box> }>
export const CUTS = MAN.cuts as Record<string, { w: number; h: number }>
export const tex = (id: string) => `v6/tex/${id}.jpg`
export const cut = (name: string) => `v6/cut/${name}.png`
export const box = (id: string, name: string) => PAGES[id].boxes[name]
export const centre = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2]

// Camera track: keys at absolute scene frames, each segment with its own ease.
export type Key = [number, Cam, ((t: number) => number)?]
export const FLY = bezier(0.55, 0, 0.18, 1) // cursor-flyover camera leg
export const SOFT = bezier(0.33, 0, 0.15, 1) // PageCam default
const clampCam = (c: Cam, pageH = 99999): Cam => {
  const hw = 960 / c.zoom, hh = 540 / c.zoom
  return { ...c, cx: Math.min(Math.max(c.cx, hw), 1920 - hw), cy: Math.min(Math.max(c.cy, hh), Math.max(hh, pageH - hh)) }
}
export const trackIn = (keys: Key[], f: number, pageH?: number) => clampCam(track(keys, f), pageH)
export const track = (keys: Key[], f: number): Cam => {
  if (f <= keys[0][0]) return keys[0][1]
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, a] = keys[i]
    const [f1, b, ease = SOFT] = keys[i + 1]
    if (f <= f1) {
      const t = ease(Math.min(1, Math.max(0, (f - f0) / Math.max(1e-6, f1 - f0))))
      const l = (p: number | undefined, q: number | undefined, d: number) => mix(p ?? d, q ?? d, t)
      const has3D = [a, b].some((k) => k.rotX !== undefined || k.rotY !== undefined || k.persp !== undefined)
      const out: Cam = { cx: l(a.cx, b.cx, 0), cy: l(a.cy, b.cy, 0), zoom: l(a.zoom, b.zoom, 1) }
      if (has3D) Object.assign(out, { rotX: l(a.rotX, b.rotX, 0), rotY: l(a.rotY, b.rotY, 0), persp: l(a.persp, b.persp, 1400) })
      return out
    }
  }
  return keys[keys.length - 1][1]
}
export const toScreen = (c: Cam, x: number, y: number): [number, number] => [960 + (x - c.cx) * c.zoom, 540 + (y - c.cy) * c.zoom]

// One full-page screenshot under the camera; children are page-space overlays.
export const Page: React.FC<{ id: string; cam: Cam; children?: React.ReactNode; dim?: number }> = ({ id, cam, children, dim = 0 }) => {
  const frame = useCurrentFrame()
  const key: CamKey = { frame, ...cam }
  return (
    <AbsoluteFill style={{ background: '#faf7f2' }}>
      <PageCam src={tex(id)} pageH={PAGES[id].h} keys={[key]}>{children}</PageCam>
      {dim > 0 && <AbsoluteFill style={{ background: `rgba(8,18,13,${dim})` }} />}
    </AbsoluteFill>
  )
}

// Amber focus ring drawn in page space.
export const Ring: React.FC<{ b: Box; from: number; pad?: number; color?: string }> = ({ b, from, pad = 8, color = C.amber }) => {
  const f = useCurrentFrame()
  const t = ramp(f, from, 12, EASE.overshoot)
  if (f < from) return null
  const s = mix(1.12, 1, t)
  return (
    <div style={{
      position: 'absolute', left: b.x - pad, top: b.y - pad, width: b.w + pad * 2, height: b.h + pad * 2,
      borderRadius: 14, border: `3px solid ${color}`, opacity: Math.min(1, t * 1.4),
      transform: `scale(${s})`, boxShadow: `0 0 0 6px rgba(212,164,58,0.18), 0 0 24px rgba(212,164,58,0.35)`,
    }} />
  )
}

// Pointer: 40px on screen, leads the camera, press + ripple on click.
export const Cursor: React.FC<{ x: number; y: number; click?: number; hide?: number; show?: number }> = ({ x, y, click, hide, show = 0 }) => {
  const f = useCurrentFrame()
  let s = 1
  if (click !== undefined && f >= click) {
    const p = (f - click) / 3
    s = p < 1 ? mix(1, 0.84, p) : mix(0.84, 1, ramp(f, click + 3, 8, EASE.overshoot))
  }
  const o = Math.min(ramp(f, show, 6), hide !== undefined ? 1 - ramp(f, hide, 6) : 1)
  const rp = click !== undefined ? (f - click) / 18 : -1
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {rp >= 0 && rp <= 1 && (
        <div style={{
          position: 'absolute', left: x - 40, top: y - 40, width: 80, height: 80, borderRadius: 40,
          border: `3px solid ${C.amber}`, transform: `scale(${mix(0.3, 1.5, EASE.out(rp))})`, opacity: 1 - rp,
        }} />
      )}
      <svg width={40} height={40} viewBox="0 0 24 24" style={{
        position: 'absolute', left: x - 6, top: y - 3, opacity: o, transform: `scale(${s})`, transformOrigin: '6px 3px',
        filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.35))',
      }}>
        <path d="M5 2.5 L5 19 L9.3 15 L12.2 21.5 L15 20.3 L12.2 14 L18 14 Z" fill="#fff" stroke={C.ink} strokeWidth={1.4} strokeLinejoin="round" />
      </svg>
    </AbsoluteFill>
  )
}

// Bottom caption, 56px (rule Q11). Changes text at the given frames.
export const Caption: React.FC<{ lines: [number, string][]; end: number; side?: 'supplier' | 'reseller' }> = ({ lines, end, side }) => {
  const f = useCurrentFrame()
  let idx = -1
  lines.forEach(([at], i) => { if (f >= at) idx = i })
  if (idx < 0) return null
  const [at, text] = lines[idx]
  if (!text) return null
  const t = ramp(f, at, 12, EASE.snappy)
  const out = ramp(f, end - 8, 8, EASE.exit)
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 58, pointerEvents: 'none' }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 24,
        fontFamily: HEADING, fontWeight: 700, fontSize: 56, letterSpacing: -1, color: C.cream,
        background: 'rgba(18,51,36,0.94)', padding: side ? '14px 40px 14px 16px' : '18px 40px', borderRadius: 22, boxShadow: softShadow(3),
        opacity: t * (1 - out), transform: `translateY(${mix(26, 0, t)}px)`, filter: `blur(${mix(6, 0, t)}px)`,
      }}>{side && <SideTag side={side} />}{text}</div>
    </AbsoluteFill>
  )
}

const SideTag: React.FC<{ side: 'supplier' | 'reseller' }> = ({ side }) => {
  const sup = side === 'supplier'
  return (
    <span style={{
      fontFamily: BODY, fontWeight: 600, fontSize: 32, letterSpacing: 0, padding: '8px 22px', borderRadius: 14,
      color: sup ? C.ink : C.cream, background: sup ? C.amber : '#2f6b4c',
    }}>{sup ? 'Supplier' : 'Reseller'}</span>
  )
}

// Which side of the marketplace we're watching (legacy chip, unused).
export const Side: React.FC<{ side: 'supplier' | 'reseller' }> = ({ side }) => {
  const f = useCurrentFrame()
  const t = ramp(f, 0, 10, EASE.snappy)
  const sup = side === 'supplier'
  return (
    <div style={{
      position: 'absolute', left: '50%', bottom: 176, display: 'flex', alignItems: 'center', gap: 14,
      fontFamily: BODY, fontWeight: 600, fontSize: 32, color: sup ? C.ink : C.cream,
      background: sup ? C.amber : C.green, padding: '10px 26px 10px 20px', borderRadius: 999,
      boxShadow: softShadow(2), opacity: t, transform: `translateX(-50%) translateY(${mix(16, 0, t)}px)`,
    }}>
      <span style={{ width: 14, height: 14, borderRadius: 7, background: sup ? C.green : C.amber }} />
      {sup ? 'Supplier' : 'Reseller'}
    </div>
  )
}

export const Stage: React.FC<{ children?: React.ReactNode; tone?: 'green' | 'paper' }> = ({ children, tone = 'green' }) => (
  <AbsoluteFill style={{
    background: tone === 'green'
      ? `radial-gradient(ellipse 70% 60% at 50% 42%, #24573e 0%, ${C.greenDeep} 55%, #0b1f16 100%)`
      : `radial-gradient(ellipse 80% 70% at 40% 30%, #fbf8f1 0%, ${C.cream} 60%, ${C.creamDeep} 100%)`,
  }}>
    {children}
    <Vignette strength={tone === 'green' ? 0.45 : 0.12} color={tone === 'green' ? '#04100a' : '#3a3220'} inner={0.5} />
    <Grain opacity={tone === 'green' ? 0.08 : 0.05} blend={tone === 'green' ? 'soft-light' : 'overlay'} />
  </AbsoluteFill>
)
