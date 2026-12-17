// Pure timeline maths for the tutorial: which beat is on screen, where the
// page is scrolled and where the camera points, as functions of the frame.
import type { Beat, Box, MarkRef, Segment } from './script'
import type { Guide } from './guides'
import { EASE, mix, ramp } from '../fx/Polish'

export type Tile = { file: string; y: number; h: number }
export type State = { url: string; header: number; view?: boolean; scrollY?: number; h: number; tiles: Tile[]; foot?: { file: string; h: number }; marks: Record<string, Box> }

// Phone geometry (css px of the captured page; S = output px per css px).
export const S = 1.5
export const VW = 390
export const VH = 740
export const STATUS = 40
export const ADDR = 52
export const TOOL = 46
export const SCREEN_H = STATUS + ADDR + VH + TOOL
export const BEZEL = 14
export const PHONE_TOP = 372
export const SCREEN_LEFT = 540 - (VW * S) / 2
export const SCREEN_TOP = PHONE_TOP + BEZEL
export const VIEW_TOP = SCREEN_TOP + (STATUS + ADDR) * S
const VISIBLE_CENTRE = 57 + (VH - 57) / 2 // below the sticky header

export const state = (g: Guide, name: string): State => {
  const s = g.states[name]
  if (!s) throw new Error(`No captured state ${name}`)
  return s
}

export const resolve = (g: Guide, ref: MarkRef, stateName: string): Box => {
  if (typeof ref !== 'string') return ref
  const [st, key] = ref.includes(':') ? ref.split(':') : [stateName, ref]
  const box = state(g, st).marks[key]
  if (!box) throw new Error(`No mark ${key} on ${st}`)
  return box
}

export const focusBoxes = (g: Guide, beat: Beat): Box[] =>
  beat.focus === undefined ? [] : (Array.isArray(beat.focus) ? beat.focus : [beat.focus]).map((r) => resolve(g, r, beat.state))

// A box's y on the page at a scroll (a fixed box moves with the screen).
export const pageY = (b: Box, scroll: number) => (b.fixed ? b.y + scroll : b.y)

const union = (boxes: Box[]): Box => {
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y))
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

const maxScroll = (s: State) => (s.view ? s.scrollY ?? 0 : Math.max(0, s.h - VH))
const clampScroll = (s: State, y: number) => (s.view ? s.scrollY ?? 0 : Math.min(Math.max(0, y), maxScroll(s)))

// Target scroll and camera of every beat, per chapter, per guide.
type Plan = { target: number; startScroll: number; z: number; px: number; py: number }
const plansOf = (g: Guide): Plan[][] => g.chapters.map((ch) => {
  const st = (n: string) => state(g, n)
  const targets: number[] = []
  ch.beats.forEach((b, i) => {
    const s = st(b.state)
    const prev = i > 0 ? ch.beats[i - 1] : null
    const onPage = focusBoxes(g, b).filter((x) => !x.fixed)
    let y: number
    if (s.view) y = s.scrollY ?? 0
    else if (b.scroll !== undefined) y = b.scroll
    else if (onPage.length) { const u = union(onPage); y = u.y + u.h / 2 - VISIBLE_CENTRE }
    else if (prev && st(prev.state).url === s.url && !st(prev.state).view) y = targets[i - 1]
    else y = 0
    targets.push(clampScroll(s, y))
  })
  // A menu or dialog was captured at some scroll: arrive there first.
  ch.beats.forEach((b, i) => {
    const next = ch.beats[i + 1]
    if (next && st(next.state).view && !st(b.state).view && b.scroll === undefined && st(next.state).url === st(b.state).url) {
      targets[i] = clampScroll(st(b.state), st(next.state).scrollY ?? 0)
    }
  })
  return ch.beats.map((b, i) => {
    const s = st(b.state)
    const prev = i > 0 ? ch.beats[i - 1] : null
    const sameUrl = prev && st(prev.state).url === s.url
    const startScroll = s.view ? targets[i] : sameUrl ? Math.min(targets[i - 1], maxScroll(s)) : 0
    const z = b.zoom ?? 1
    let px = 540, py = VIEW_TOP + (VH * S) / 2
    if (b.focus !== undefined) {
      const u = union(focusBoxes(g, b).map((x) => ({ ...x, y: pageY(x, targets[i]) })))
      px = SCREEN_LEFT + (u.x + u.w / 2) * S
      py = VIEW_TOP + (u.y + u.h / 2 - targets[i]) * S
    }
    return { target: targets[i], startScroll, z, px, py }
  })
})
const PLANS = new Map<string, Plan[][]>()
export const plan = (g: Guide, chapter: number, index: number) => {
  if (!PLANS.has(g.key)) PLANS.set(g.key, plansOf(g))
  return PLANS.get(g.key)![chapter][index]
}

export const scrollAt = (g: Guide, chapter: number, index: number, t: number) => {
  const p = plan(g, chapter, index)
  return mix(p.startScroll, p.target, ramp(t, 2, 30, EASE.smooth))
}

export type Cam = { z: number; tx: number; ty: number }
const camOf = (p: { z: number; px: number; py: number }): Cam => {
  // Move the focus towards the middle of the frame as the camera pushes in.
  const a = Math.min(1, Math.max(0, (p.z - 1) / 0.4)) * 0.85
  const qx = p.px + (540 - p.px) * a
  const qy = p.py + (1040 - p.py) * a
  // Keep the zoomed phone covering its resting place: no empty margin opens up.
  const L = SCREEN_LEFT - BEZEL, R = L + VW * S + BEZEL * 2, T = PHONE_TOP, B = T + SCREEN_H * S + BEZEL * 2
  const tx = Math.min(L - p.z * L, Math.max(R - p.z * R, qx - p.z * p.px))
  const ty = Math.min(T - p.z * T, Math.max(B - p.z * B, qy - p.z * p.py))
  return { z: p.z, tx, ty }
}
const IDENT: Cam = { z: 1, tx: 0, ty: 0 }

export const camAt = (g: Guide, seg: Segment, frame: number): Cam => {
  if (seg.kind !== 'beat') return IDENT
  const t = frame - seg.start
  const cur = camOf(plan(g, seg.chapter, seg.index))
  const prev = seg.index > 0 ? camOf(plan(g, seg.chapter, seg.index - 1)) : IDENT
  const k = ramp(t, 0, 28, EASE.smooth)
  // Ease back out before the chapter ends.
  const last = seg.index === g.chapters[seg.chapter].beats.length - 1
  const out = last ? ramp(t, seg.dur - 24, 22, EASE.smooth) : 0
  const c = { z: mix(prev.z, cur.z, k), tx: mix(prev.tx, cur.tx, k), ty: mix(prev.ty, cur.ty, k) }
  return { z: mix(c.z, 1, out), tx: mix(c.tx, 0, out), ty: mix(c.ty, 0, out) }
}

export const segmentAt = (segs: Segment[], frame: number) => {
  for (let i = segs.length - 1; i >= 0; i--) if (frame >= segs[i].start) return segs[i]
  return segs[0]
}
