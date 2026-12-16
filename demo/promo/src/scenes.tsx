import React from 'react'
import { AbsoluteFill, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { Appear, Backdrop, BrowserFrame, Headline, LiveDot, SideTag, useView } from './components'
import { type Box, type Shot, type View, whole } from './shots'
import { BODY, C, CTA, HEADING } from './theme'

// click: the part the cursor clicks at 45% of the scene; the camera holds
// until then and zooms (to the last view) after.
// after: the page the click leads to. It replaces the screen a moment after the
// click (or, with no click, at 45% + lag frames), so every click visibly does
// something; the camera then moves to after.view and after.highlight lights up.
// start: for a different page, the camera cuts to start at the swap and then
// eases to view (otherwise it pans from the old page's position).
export type After = { shot: Shot; view?: View; start?: View; highlight?: string; lag?: number }
export type Pane = { shot: Shot; views: View[]; url: string; highlight?: string; click?: string; after?: After }

const CLICK_AT = 0.45

function paneProps(pane: Pane, duration: number) {
  const clickBox = pane.click ? pane.shot.boxes[pane.click] : undefined
  const clickAt = Math.round(duration * CLICK_AT)
  const a = pane.after
  const swapAt = clickAt + (clickBox ? 6 : 0) + (a?.lag ?? 0)
  const v0 = pane.views[0]
  const last = a?.view ?? pane.views[pane.views.length - 1]
  const views = clickBox || a ? [v0, v0, last] : pane.views
  let highlight: Box | undefined
  let highlightFrom = Math.round(duration * 0.45)
  if (a?.highlight && a.shot.boxes[a.highlight]) {
    highlight = a.shot.boxes[a.highlight]
    highlightFrom = swapAt + 14
  } else {
    const hlName = pane.highlight ?? (a ? undefined : pane.click)
    highlight = hlName ? pane.shot.boxes[hlName] : undefined
    if (clickBox) highlightFrom = clickAt + 6
  }
  return { views, clickBox, clickAt, highlight, highlightFrom, afterShot: a?.shot, swapAt, start: a?.start, end: last }
}

function usePaneView(p: ReturnType<typeof paneProps>, duration: number): View {
  const frame = useCurrentFrame()
  const panned = useView(p.views, duration)
  if (!p.start || frame < p.swapAt + 2) return p.start ? p.views[0] : panned
  const t = interpolate(frame, [p.swapAt + 8, p.swapAt + 34], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const e = t * t * (3 - 2 * t)
  const a = p.start, b = p.end
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: a.w + (b.w - a.w) * e }
}

// Each feature opens on its title alone, big and centred; the title then
// shrinks up to the top and the screen rises in beneath it.
export const INTRO = 34

function TitleMorph({ kicker, text, dark, live }: { kicker?: string; text: string; dark: boolean; live: boolean }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const enter = spring({ frame: frame - 2, fps, config: { damping: 18, stiffness: 110 } })
  const move = spring({ frame: frame - (INTRO - 12), fps, config: { damping: 22, stiffness: 90 } })
  const scale = interpolate(move, [0, 1], [1.75, 1])
  const y = interpolate(move, [0, 1], [400, 44])
  const words = text.split(' ')
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: y, display: 'flex', justifyContent: 'center', zIndex: 5 }}>
      <div style={{ textAlign: 'center', transform: `scale(${scale})`, transformOrigin: 'top center', maxWidth: 1500 }}>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', alignItems: 'center', marginBottom: 12, opacity: enter }}>
          {live && <LiveDot />}
          {kicker && (
            <span style={{ fontFamily: BODY, fontWeight: 600, fontSize: 22, letterSpacing: '0.16em', textTransform: 'uppercase', color: dark ? C.amber : C.green }}>{kicker}</span>
          )}
        </div>
        <div style={{ fontFamily: HEADING, fontWeight: 800, fontSize: 64, lineHeight: 1.05, letterSpacing: '-0.03em', color: dark ? C.white : C.ink }}>
          {words.map((w, i) => {
            const p = spring({ frame: frame - 4 - i * 3, fps, config: { damping: 16, stiffness: 120 } })
            return (
              <span key={i} style={{ display: 'inline-block', marginRight: '0.25em', opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
                {w}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}

type SceneText = { duration: number; kicker?: string; text: string; live?: boolean; dark?: boolean }

// One browser.
export function BrowserScene({ duration, kicker, text, pane, live = false, dark = false }: SceneText & { pane: Pane }) {
  const inner = duration - INTRO
  return (
    <AbsoluteFill>
      <Backdrop dark={dark} />
      <TitleMorph kicker={kicker} text={text} dark={dark} live={live} />
      <Sequence from={INTRO - 6} layout="none">
        <BrowserBody pane={pane} duration={inner + 6} />
      </Sequence>
    </AbsoluteFill>
  )
}

function BrowserBody({ pane, duration }: { pane: Pane; duration: number }) {
  const p = paneProps(pane, duration)
  const view = usePaneView(p, duration)
  return (
    <>
      <div style={{ position: 'absolute', right: 300, top: 196, zIndex: 3 }}>
        <SideTag side={pane.shot.side} delay={4} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 222, display: 'flex', justifyContent: 'center' }}>
        <Appear delay={0} y={120}>
          <BrowserFrame shot={pane.shot} view={view} width={1300} url={pane.url} highlight={p.highlight} highlightFrom={p.highlightFrom} clickBox={p.clickBox} clickAt={p.clickAt} afterShot={p.afterShot} swapAt={p.swapAt} />
        </Appear>
      </div>
    </>
  )
}

// Supplier and buyer side by side.
export function SplitScene({ duration, kicker, text, left, right, live = false, dark = false }: SceneText & { left: Pane; right: Pane }) {
  return (
    <AbsoluteFill>
      <Backdrop dark={dark} />
      <TitleMorph kicker={kicker} text={text} dark={dark} live={live} />
      <Sequence from={INTRO - 6} layout="none">
        <SplitBody left={left} right={right} duration={duration - INTRO + 6} />
      </Sequence>
    </AbsoluteFill>
  )
}

function SplitBody({ left, right, duration }: { left: Pane; right: Pane; duration: number }) {
  const lp = paneProps(left, duration)
  const rp = paneProps(right, duration)
  const lv = usePaneView(lp, duration)
  const rv = usePaneView(rp, duration)
  return (
    <div style={{ position: 'absolute', left: 70, right: 70, top: 250, display: 'flex', justifyContent: 'space-between' }}>
      {[
        { pane: left, view: lv, p: lp, delay: 0 },
        { pane: right, view: rv, p: rp, delay: 8 },
      ].map(({ pane, view, p, delay }) => (
        <Appear key={pane.shot.id} delay={delay} y={120}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'center' }}>
            <SideTag side={pane.shot.side} delay={delay + 6} />
            <BrowserFrame shot={pane.shot} view={view} width={870} url={pane.url} highlight={p.highlight} highlightFrom={p.highlightFrom} clickBox={p.clickBox} clickAt={p.clickAt} afterShot={p.afterShot} swapAt={p.swapAt} />
          </div>
        </Appear>
      ))}
    </div>
  )
}

// A chapter break: one big line, nothing else.
export function ChapterScene({ kicker, text, live = false }: { duration: number; kicker?: string; text: string; live?: boolean }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = spring({ frame: frame - 2, fps, config: { damping: 14 } })
  const words = text.split(' ')
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Backdrop dark />
      <div style={{ textAlign: 'center', zIndex: 1 }}>
        {live && (
          <div style={{ transform: `scale(${1.6 * p})`, marginBottom: 46, display: 'inline-block' }}>
            <LiveDot />
          </div>
        )}
        {kicker && <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: 30, letterSpacing: '0.18em', textTransform: 'uppercase', color: C.amber, opacity: p, marginBottom: 18 }}>{kicker}</div>}
        <div style={{ fontFamily: HEADING, fontWeight: 800, fontSize: 132, lineHeight: 1, letterSpacing: '-0.04em', color: C.white, maxWidth: 1600 }}>
          {words.map((w, i) => {
            const q = spring({ frame: frame - 6 - i * 4, fps, config: { damping: 16, stiffness: 120 } })
            return (
              <span key={i} style={{ display: 'inline-block', marginRight: '0.24em', opacity: q, transform: `translateY(${(1 - q) * 50}px)` }}>
                {w}
              </span>
            )
          })}
        </div>
      </div>
    </AbsoluteFill>
  )
}

export function IntroScene() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const logo = spring({ frame: frame - 2, fps, config: { damping: 14 } })
  const line = spring({ frame: frame - 14, fps, config: { damping: 200 } })
  const sub = spring({ frame: frame - 26, fps, config: { damping: 200 } })
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Backdrop dark />
      <div style={{ textAlign: 'center', zIndex: 1 }}>
        <div style={{ fontFamily: HEADING, fontWeight: 800, fontSize: 200, letterSpacing: '-0.04em', color: C.white, transform: `scale(${0.8 + 0.2 * logo})`, opacity: logo }}>
          Vint<span style={{ color: C.amber }}>AI</span>
        </div>
        <div style={{ fontFamily: HEADING, fontWeight: 600, fontSize: 64, color: C.white, opacity: line, transform: `translateY(${(1 - line) * 20}px)`, marginTop: 8 }}>
          Wholesale vintage, live.
        </div>
        <div style={{ fontFamily: BODY, fontSize: 30, color: 'rgba(255,255,255,0.72)', opacity: sub, marginTop: 22 }}>
          Suppliers sell bales on live video. Resellers buy in seconds.
        </div>
      </div>
    </AbsoluteFill>
  )
}

const FEATURES = [
  { icon: '🎥', title: 'Live selling', body: 'Go live from the browser and present any bale on stream.' },
  { icon: '🤖', title: 'AI grade check', body: 'Three frames from the live feed, checked against the declared A/B/C grade.' },
  { icon: '⚡', title: 'Buy Now', body: 'Fixed prices, no bidding. Stock updates for every viewer instantly.' },
  { icon: '📦', title: 'Orders handled', body: 'Secure payments, shipping details and order tracking built in.' },
]

export function FeaturesScene() {
  return (
    <AbsoluteFill>
      <Backdrop dark />
      <div style={{ position: 'absolute', left: 120, right: 120, top: 110 }}>
        <Headline dark kicker="One platform" text="Built for UK wholesale vintage." />
      </div>
      <div style={{ position: 'absolute', left: 120, right: 120, top: 400, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 32 }}>
        {FEATURES.map((f, i) => (
          <Appear key={f.title} delay={14 + i * 8} y={60}>
            <div style={{ height: 380, borderRadius: 26, padding: 40, background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ fontSize: 64 }}>{f.icon}</div>
              <div style={{ fontFamily: HEADING, fontWeight: 700, fontSize: 40, color: C.white }}>{f.title}</div>
              <div style={{ fontFamily: BODY, fontSize: 26, lineHeight: 1.4, color: 'rgba(255,255,255,0.75)' }}>{f.body}</div>
            </div>
          </Appear>
        ))}
      </div>
    </AbsoluteFill>
  )
}

export function OutroScene() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = spring({ frame: frame - 4, fps, config: { damping: 14 } })
  const q = spring({ frame: frame - 16, fps, config: { damping: 200 } })
  const r = spring({ frame: frame - 30, fps, config: { damping: 16 } })
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Backdrop dark />
      <div style={{ textAlign: 'center', zIndex: 1 }}>
        <div style={{ fontFamily: HEADING, fontWeight: 800, fontSize: 170, letterSpacing: '-0.04em', color: C.white, opacity: p, transform: `scale(${0.85 + 0.15 * p})` }}>
          Vint<span style={{ color: C.amber }}>AI</span>
        </div>
        <div style={{ fontFamily: HEADING, fontWeight: 600, fontSize: 52, color: C.white, opacity: q, marginTop: 6 }}>Go live. Grade with AI. Sell with Buy Now.</div>
        <div style={{ marginTop: 56, display: 'inline-block', padding: '20px 48px', borderRadius: 999, background: C.amber, color: C.ink, fontFamily: HEADING, fontWeight: 700, fontSize: 40, transform: `scale(${r})` }}>
          {CTA.line}
        </div>
        {CTA.contact && <div style={{ marginTop: 28, fontFamily: BODY, fontWeight: 500, fontSize: 32, color: 'rgba(255,255,255,0.8)', opacity: r }}>{CTA.contact}</div>}
      </div>
    </AbsoluteFill>
  )
}

// A two-second cold open on the live stream, before anything is explained.
export function TeaserScene({ shot, from, to }: { duration: number; shot: Shot; from: View; to: View }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const { durationInFrames } = useVideoConfig()
  const t = interpolate(frame, [0, durationInFrames], [0, 1], { extrapolateRight: 'clamp' })
  const view = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, w: from.w + (to.w - from.w) * t }
  const pop = spring({ frame, fps, config: { damping: 16, stiffness: 120 } })
  return (
    <AbsoluteFill>
      <Backdrop dark />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 70, display: 'flex', justifyContent: 'center', gap: 18, alignItems: 'center', opacity: pop }}>
        <LiveDot />
        <span style={{ fontFamily: BODY, fontWeight: 600, fontSize: 26, letterSpacing: '0.16em', textTransform: 'uppercase', color: C.amber }}>Selling now</span>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 150, display: 'flex', justifyContent: 'center', transform: `scale(${0.94 + 0.06 * pop})` }}>
        <BrowserFrame shot={shot} view={view} width={1440} url="/live/…/watch" />
      </div>
    </AbsoluteFill>
  )
}
