import React from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { Appear, Backdrop, BrowserFrame, Headline, LiveDot, SideTag, useView } from './components'
import { type Box, type Shot, type View, whole } from './shots'
import { BODY, C, HEADING } from './theme'

// click: the part the cursor clicks at 45% of the scene; the camera holds
// until then and zooms (to the last view) after.
export type Pane = { shot: Shot; views: View[]; url: string; highlight?: string; click?: string }

const CLICK_AT = 0.45

function paneProps(pane: Pane, duration: number, delay = 0) {
  const clickBox = pane.click ? pane.shot.boxes[pane.click] : undefined
  const clickAt = Math.round(duration * CLICK_AT) + delay
  const views = clickBox ? [pane.views[0], pane.views[0], pane.views[pane.views.length - 1]] : pane.views
  const hlName = pane.highlight ?? pane.click
  const highlight: Box | undefined = hlName ? pane.shot.boxes[hlName] : undefined
  return { views, clickBox, clickAt, highlight, highlightFrom: clickBox ? clickAt + 6 : Math.round(duration * 0.45) + delay }
}

// One browser, headline on top.
export function BrowserScene({ duration, kicker, text, pane, live = false }: { duration: number; kicker?: string; text: string; pane: Pane; live?: boolean }) {
  const p = paneProps(pane, duration)
  const view = useView(p.views, duration)
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: 'absolute', left: 120, right: 120, top: 56, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Headline kicker={kicker} text={text} />
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          {live && <LiveDot />}
          <SideTag side={pane.shot.side} />
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 214, display: 'flex', justifyContent: 'center' }}>
        <Appear delay={2}>
          <BrowserFrame shot={pane.shot} view={view} width={1320} url={pane.url} highlight={p.highlight} highlightFrom={p.highlightFrom} clickBox={p.clickBox} clickAt={p.clickAt} />
        </Appear>
      </div>
    </AbsoluteFill>
  )
}

// Supplier and buyer side by side.
export function SplitScene({ duration, kicker, text, left, right, live = false }: { duration: number; kicker?: string; text: string; left: Pane; right: Pane; live?: boolean }) {
  const lp = paneProps(left, duration)
  const rp = paneProps(right, duration)
  const lv = useView(lp.views, duration)
  const rv = useView(rp.views, duration)
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: 'absolute', left: 110, right: 110, top: 64, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Headline kicker={kicker} text={text} />
        {live && <LiveDot />}
      </div>
      <div style={{ position: 'absolute', left: 70, right: 70, top: 300, display: 'flex', justifyContent: 'space-between' }}>
        {[
          { pane: left, view: lv, p: lp, delay: 2 },
          { pane: right, view: rv, p: rp, delay: 10 },
        ].map(({ pane, view, p, delay }) => (
          <Appear key={pane.shot.id} delay={delay}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'center' }}>
              <SideTag side={pane.shot.side} delay={delay + 6} />
              <BrowserFrame shot={pane.shot} view={view} width={870} url={pane.url} highlight={p.highlight} highlightFrom={p.highlightFrom} clickBox={p.clickBox} clickAt={p.clickAt} />
            </div>
          </Appear>
        ))}
      </div>
    </AbsoluteFill>
  )
}

// Three pages fanned out, for "lots to browse".
export function FanScene({ kicker, text, shots }: { duration: number; kicker?: string; text: string; shots: { shot: Shot; url: string }[] }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: 'absolute', left: 120, right: 120, top: 56 }}>
        <Headline kicker={kicker} text={text} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 300, height: 700 }}>
        {shots.map(({ shot, url }, i) => {
          const p = spring({ frame: frame - 6 - i * 7, fps, config: { damping: 16, stiffness: 80 } })
          const offset = (i - (shots.length - 1) / 2) * 470
          const rot = (i - (shots.length - 1) / 2) * 5
          return (
            <div
              key={shot.id}
              style={{
                position: 'absolute',
                left: '50%',
                top: 20 + Math.abs(i - 1) * 40,
                transform: `translateX(calc(-50% + ${offset * p}px)) translateY(${(1 - p) * 200}px) rotate(${rot * p}deg)`,
                opacity: Math.min(1, p * 1.5),
                zIndex: i === 1 ? 2 : 1,
              }}
            >
              <BrowserFrame shot={shot} view={whole(shot)} width={720} url={url} />
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

export function IntroScene() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const logo = spring({ frame: frame - 6, fps, config: { damping: 14 } })
  const line = spring({ frame: frame - 26, fps, config: { damping: 200 } })
  const sub = spring({ frame: frame - 44, fps, config: { damping: 200 } })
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
        <Headline dark kicker="One platform" text="Everything a bale trade needs." />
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
  const q = spring({ frame: frame - 22, fps, config: { damping: 200 } })
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Backdrop dark />
      <div style={{ textAlign: 'center', zIndex: 1 }}>
        <div style={{ fontFamily: HEADING, fontWeight: 800, fontSize: 170, letterSpacing: '-0.04em', color: C.white, opacity: p, transform: `scale(${0.85 + 0.15 * p})` }}>
          Vint<span style={{ color: C.amber }}>AI</span>
        </div>
        <div style={{ fontFamily: HEADING, fontWeight: 600, fontSize: 52, color: C.white, opacity: q, marginTop: 6 }}>Go live. Grade with AI. Sell with Buy Now.</div>
      </div>
    </AbsoluteFill>
  )
}
