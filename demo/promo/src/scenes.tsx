import React from 'react'
import { AbsoluteFill, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from 'remotion'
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

// Each feature opens on its title alone, big and centred; the title then
// shrinks up to the top and the screen rises in beneath it.
export const INTRO = 42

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
  const view = useView(p.views, duration)
  return (
    <>
      <div style={{ position: 'absolute', right: 300, top: 196, zIndex: 3 }}>
        <SideTag side={pane.shot.side} delay={4} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 222, display: 'flex', justifyContent: 'center' }}>
        <Appear delay={0} y={120}>
          <BrowserFrame shot={pane.shot} view={view} width={1300} url={pane.url} highlight={p.highlight} highlightFrom={p.highlightFrom} clickBox={p.clickBox} clickAt={p.clickAt} />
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
  const lv = useView(lp.views, duration)
  const rv = useView(rp.views, duration)
  return (
    <div style={{ position: 'absolute', left: 70, right: 70, top: 250, display: 'flex', justifyContent: 'space-between' }}>
      {[
        { pane: left, view: lv, p: lp, delay: 0 },
        { pane: right, view: rv, p: rp, delay: 8 },
      ].map(({ pane, view, p, delay }) => (
        <Appear key={pane.shot.id} delay={delay} y={120}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'center' }}>
            <SideTag side={pane.shot.side} delay={delay + 6} />
            <BrowserFrame shot={pane.shot} view={view} width={870} url={pane.url} highlight={p.highlight} highlightFrom={p.highlightFrom} clickBox={p.clickBox} clickAt={p.clickAt} />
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

// Three pages fanned out, for "lots to browse".
export function FanScene({ kicker, text, shots }: { duration: number; kicker?: string; text: string; shots: { shot: Shot; url: string }[] }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  return (
    <AbsoluteFill>
      <Backdrop />
      <TitleMorph kicker={kicker} text={text} dark={false} live={false} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 280, height: 700 }}>
        {shots.map(({ shot, url }, i) => {
          const p = spring({ frame: frame - (INTRO - 6) - i * 7, fps, config: { damping: 16, stiffness: 80 } })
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
