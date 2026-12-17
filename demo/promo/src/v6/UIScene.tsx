// cursor-flyover shot card: the cursor leads, the camera follows 2f later over
// a 20f leg, click at leg+22, the page swaps to where the click leads.
import React from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { Caption, Cursor, Page, Ring, PAGES, trackIn, toScreen, FLY, EASE, ramp, mix, type Box, type Key } from './kit'

export type Phase = {
  from: number // scene frame this page starts
  id: string
  keys: Key[]
  side?: 'supplier' | 'reseller'
  rings?: { b: Box; at: number }[]
  overlay?: (f: number) => React.ReactNode // page-space extras
}
export type Click = { from: [number, number]; to: [number, number]; move: number; at: number; phase?: number }

export const UIScene: React.FC<{
  side: 'supplier' | 'reseller'
  phases: Phase[]
  click?: Click | Click[]
  caption: [number, string][]
  dur: number
  screen?: (f: number) => React.ReactNode // screen-space extras
}> = ({ side, phases, click, caption, dur, screen }) => {
  const f = useCurrentFrame()
  let ph = phases[0]
  for (const p of phases) if (f >= p.from) ph = p
  const cam = trackIn(ph.keys, f, PAGES[ph.id].h)
  const clicks = click ? (Array.isArray(click) ? click : [click]) : []
  const cursors = clicks.map((c, i) => {
    if (f < c.move - 8 || f >= c.at + 14) return null
    const cp = phases[c.phase ?? 0]
    const t = ramp(f, c.move, c.at - 2 - c.move, FLY)
    const [sx, sy] = toScreen(trackIn(cp.keys, f, PAGES[cp.id].h), mix(c.from[0], c.to[0], t), mix(c.from[1], c.to[1], t))
    return <Cursor key={i} x={sx} y={sy} click={c.at} hide={c.at + 6} show={c.move - 8} />
  })
  return (
    <AbsoluteFill>
      <Page id={ph.id} cam={cam}>
        {(ph.rings ?? []).map((r, i) => <Ring key={i} b={r.b} from={r.at} />)}
        {ph.overlay?.(f)}
      </Page>
      {screen?.(f)}
      {cursors}
      <Caption lines={caption} end={dur} side={ph.side ?? side} />
    </AbsoluteFill>
  )
}

// Standard flyover camera: wide hold, then a leg onto the click target.
export const flyKeys = (wide: { cx: number; cy: number; zoom: number }, target: [number, number], move: number, zoomTo = 1.75): Key[] => [
  [0, wide],
  [move + 2, wide],
  [move + 22, { cx: mix(wide.cx, target[0], 0.7), cy: mix(wide.cy, target[1], 0.7), zoom: zoomTo }, FLY],
]
export { EASE }
