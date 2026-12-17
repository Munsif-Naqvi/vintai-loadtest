export type Box = { x: number; y: number; w: number; h: number }
export type Shot = {
  id: string
  side: 'supplier' | 'buyer'
  label: string
  file: string
  page: { w: number; h: number }
  boxes: Record<string, Box>
}
export type Manifest = {
  viewport: { width: number; height: number }
  scale: number
  heroListing: string
  supplier: string
  shots: Shot[]
}

// What part of a page the browser frame shows: top-left corner and width, in
// the page's CSS pixels. The height follows from the frame's aspect ratio.
export type View = { x: number; y: number; w: number }

export const ASPECT = 9 / 16

// The app keeps its content in a centred column about 1100px wide, so the
// default view crops the empty margins and shows the column larger.
const CONTENT_W = 1220

export function whole(shot: Shot): View {
  const w = Math.min(shot.page.w, CONTENT_W)
  return { x: (shot.page.w - w) / 2, y: 0, w }
}

// The content column, scrolled down to y.
export function down(shot: Shot, y: number): View {
  const v = whole(shot)
  return { ...v, y: Math.max(0, Math.min(y, shot.page.h - v.w * ASPECT)) }
}

// A view of width w centred on (cx, cy).
export function around(shot: Shot, cx: number, cy: number, w: number): View {
  return fit(shot, cx, cy, w)
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

function fit(shot: Shot, cx: number, cy: number, w: number): View {
  const width = clamp(w, 480, shot.page.w)
  const height = width * ASPECT
  return {
    w: width,
    x: clamp(cx - width / 2, 0, Math.max(0, shot.page.w - width)),
    y: clamp(cy - height / 2, 0, Math.max(0, shot.page.h - height)),
  }
}

// Frames a named part of the page with some room around it.
export function focus(shot: Shot, name: string, { pad = 1.9, minW = 760, maxW = 1920 } = {}): View {
  const b = shot.boxes[name]
  if (!b) return whole(shot)
  const w = Math.min(maxW, Math.max(minW, b.w * pad, (b.h * pad) / ASPECT))
  return fit(shot, b.x + b.w / 2, b.y + b.h / 2, w)
}

// Scrolls a full-width view down the page; at = 0 top, 1 bottom.
export function scroll(shot: Shot, at: number, w = 1920): View {
  const width = Math.min(w, shot.page.w)
  const maxY = Math.max(0, shot.page.h - width * ASPECT)
  return { x: (shot.page.w - width) / 2, y: maxY * at, w: width }
}

// Scrolls so a named part sits in the upper-middle of a full-width view.
export function scrollToPart(shot: Shot, name: string, w = 1920): View {
  const b = shot.boxes[name]
  if (!b) return whole(shot)
  const width = Math.min(w, shot.page.w)
  return fit(shot, shot.page.w / 2, b.y + (width * ASPECT) / 2 - 140, width)
}

// Frames several named parts together (e.g. the video and the item card), so
// a zoom never cuts off the part that matters. Missing parts are ignored.
export function cover(shot: Shot, names: string[], { pad = 1.08, minW = 900 } = {}): View {
  const boxes = names.map((n) => shot.boxes[n]).filter(Boolean)
  if (!boxes.length) return whole(shot)
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y))
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h))
  const w = Math.max(minW, (x1 - x0) * pad, ((y1 - y0) * pad) / ASPECT)
  return fit(shot, (x0 + x1) / 2, (y0 + y1) / 2, w)
}
