import React from 'react'
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion'
import { BODY, C, HEADING } from '../theme'
import { VerticalTicker } from './lib/VerticalTicker'
import { softShadow } from './lib/Polish'
import {
  Caption, Page, Ring, Stage, track, trackIn, box, centre, cut, CUTS, EASE, bezier, ramp, mix, type Box, type Key,
} from './kit'
import { UIScene, flyKeys } from './UIScene'

const Heading: React.CSSProperties = { fontFamily: HEADING, fontWeight: 800, letterSpacing: -3, color: C.cream }
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

// ── 1. Brand open: single wordmark, low energy, 1s+ hold (R1) ─────────────
export const OpenScene: React.FC = () => {
  const f = useCurrentFrame()
  const word = 'VintAI'.split('')
  const tag = ramp(f, 26, 14, EASE.snappy)
  const rule = ramp(f, 34, 16, EASE.out)
  return (
    <Stage>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
        <div style={{ position: 'relative', display: 'flex', ...Heading, fontSize: 220, lineHeight: 1 }}>
          {word.map((ch, i) => {
            const t = ramp(f, 4 + i * 3, 12, EASE.snappy)
            return (
              <span key={i} style={{
                display: 'inline-block', color: i >= 4 ? C.amber : C.cream, opacity: t,
                transform: `translateY(${mix(40, 0, t)}px) scale(${mix(1.25, 1, t)})`, filter: `blur(${mix(8, 0, t)}px)`,
              }}>{ch}</span>
            )
          })}
          
        </div>
        <div style={{ height: 6, width: 420 * rule, background: C.amber, borderRadius: 3, margin: '26px 0 30px' }} />
        <div style={{
          fontFamily: BODY, fontWeight: 500, fontSize: 60, color: C.cream, opacity: tag,
          transform: `translateY(${mix(20, 0, tag)}px)`,
        }}>Wholesale vintage, <i style={{ color: C.amber }}>live.</i></div>
      </AbsoluteFill>
    </Stage>
  )
}

// ── 2. spotlight-hero-card on the live buy panel ──────────────────────────
export const HeroScene: React.FC = () => {
  const f = useCurrentFrame()
  const item = { x: 1152, y: 146, w: 360, h: 414 }
  const keys: Key[] = [
    [0, { cx: 960, cy: 400, zoom: 1.32, rotX: 0, rotY: 0, persp: 1400 }],
    [40, { cx: 960, cy: 400, zoom: 1.32, rotX: 0, rotY: 0, persp: 1400 }],
    [58, { cx: 1180, cy: 390, zoom: 1.22, rotX: 6, rotY: 18, persp: 1200 }, bezier(0.6, 0, 0.2, 1)],
    [172, { cx: 1180, cy: 390, zoom: 1.22, rotX: 6, rotY: 18, persp: 1200 }, EASE.linear],
  ]
  const cam = track(keys, f)
  // spotlight wanders three stops, locks on the panel at f34
  const stops: [number, number, number][] = [[0, 520, 330], [14, 1000, 700], [24, 760, 420], [34, 1462, 477]]
  let sx = stops[0][1], sy = stops[0][2]
  for (let i = 0; i < stops.length - 1; i++) {
    const [f0, x0, y0] = stops[i], [f1, x1, y1] = stops[i + 1]
    if (f >= f0) { const t = EASE.smooth(clamp01((f - f0) / (f1 - f0))); sx = mix(x0, x1, t); sy = mix(y0, y1, t) }
  }
  { const t = ramp(f, 50, 14, EASE.smooth); sx = mix(sx, 1250, t); sy = mix(sy, 500, t) }
  const lock = ramp(f, 34, 10, EASE.snappy) + ramp(f, 50, 14, EASE.smooth) * 0.6
  const rad = mix(240, 330, lock)
  const off = 1 - ramp(f, 44, 16, EASE.smooth) * 0.08 - ramp(f, 128, 20, EASE.smooth) * 0.35
  // lifted card
  const rise = ramp(f, 56, 12, bezier(0.2, 1.25, 0.3, 1))
  const reseat = ramp(f, 124, 18, EASE.smooth)
  const bob = Math.sin((f - 56) / 40 * Math.PI * 2) * 4 * (1 - reseat)
  // slot of the panel on the tilted page (measured from the f58 framing)
  const SLOT = { x: 1150, y: 495, s: 1.1 }
  const lift = rise * (1 - reseat)
  const sc = mix(SLOT.s, 1.5, lift)
  const cw = CUTS.item.w * sc, ch = CUTS.item.h * sc
  const cx = mix(SLOT.x, 1250, lift), cy = mix(SLOT.y, 480, lift) + bob
  const beam = (a: number, d: number) => (f >= a && f <= a + d ? ((f - a) / d) * 360 : null)
  const lap = beam(68, 14) ?? beam(88, 20)
  const note = ramp(f, 72, 14, EASE.snappy) * (1 - ramp(f, 150, 12, EASE.exit))
  const mark = ramp(f, 82, 16, EASE.out)
  return (
    <AbsoluteFill>
      <Page id="12-buyer-item" cam={cam}>
        {f >= 56 && f < 142 && (
          <div style={{ position: 'absolute', left: item.x, top: item.y, width: item.w, height: item.h, borderRadius: 14,
            background: '#efe9dc', border: `2px dashed ${C.amber}`, opacity: clamp01(rise * 2) }} />
        )}
      </Page>
      <AbsoluteFill style={{
        background: `radial-gradient(circle ${rad}px at ${sx}px ${sy}px, rgba(6,14,10,${0.15 * off}) 0%, rgba(6,14,10,${0.15 * off}) 55%, rgba(6,14,10,${0.93 * off}) 100%)`,
      }} />
      {f >= 56 && (
        <div style={{
          position: 'absolute', left: cx - cw / 2, top: cy - ch / 2, width: cw, height: ch, opacity: f >= 142 ? 0 : clamp01(rise * 2),
          transform: `perspective(1400px) rotateY(${mix(-18, -8, lift)}deg) rotateX(${mix(6, 3, lift)}deg)`,
          borderRadius: 18 * sc, boxShadow: `0 ${40 * lift}px ${90 * lift}px rgba(0,0,0,0.55), 0 10px 24px rgba(0,0,0,${0.3 * lift})`,
        }}>
          <Img src={staticFile(cut('item'))} style={{ width: '100%', height: '100%', borderRadius: 18 * sc }} />
          {lap !== null && (
            <div style={{
              position: 'absolute', inset: -4, borderRadius: 20 * sc, padding: 4,
              background: `conic-gradient(from ${lap}deg, transparent 0deg, ${C.amber} 40deg, #fff3c9 60deg, transparent 100deg)`,
              WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)', WebkitMaskComposite: 'xor',
            }} />
          )}
        </div>
      )}
      <div style={{ position: 'absolute', left: 130, top: 300, width: 700, opacity: note, transform: `translateX(${mix(-40, 0, note)}px)` }}>
        <div style={{ ...Heading, fontSize: 96, lineHeight: 1.05, position: 'relative' }}>
          <span style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: -8, right: -8, bottom: 6, height: 34, background: C.amber, opacity: 0.85, transform: `scaleX(${mark})`, transformOrigin: 'left', borderRadius: 4 }} />
            <span style={{ position: 'relative' }}>Live,</span>
          </span><br />fixed price.
        </div>
        <div style={{ fontFamily: BODY, fontSize: 36, color: C.cream, opacity: 0.88, marginTop: 24, lineHeight: 1.3 }}>
          Price, stock and Buy now follow the bale on camera.
        </div>
      </div>
      <Caption lines={[[10, 'Suppliers sell bales live. Resellers buy in seconds.'], [70, '']]} end={172} />
    </AbsoluteFill>
  )
}

// ── paper-title-card: one italic accent word ───────────────────────────────
export const TitleCard: React.FC<{ words: string[]; accent: number; dur: number }> = ({ words, accent, dur }) => {
  const f = useCurrentFrame()
  const out = ramp(f, dur - 8, 8, EASE.exit)
  const ul = ramp(f, 16, 18, EASE.out)
  return (
    <Stage tone="paper">
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - out }}>
        <div style={{ display: 'flex', gap: 30, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 1500 }}>
          {words.map((w, i) => {
            const t = ramp(f, 4 + i * 4, 9, EASE.snappy)
            const acc = i === accent
            return (
              <span key={i} style={{
                position: 'relative', fontFamily: HEADING, fontWeight: 800, fontSize: 128, letterSpacing: -4, lineHeight: 1.1,
                color: acc ? C.green : C.ink, fontStyle: acc ? 'italic' : 'normal', opacity: t,
                transform: `scale(${mix(1.28, 1, t)})`, filter: `blur(${mix(7, 0, t)}px)`, display: 'inline-block',
              }}>
                {w}
                {acc && <span style={{ position: 'absolute', left: 0, bottom: 4, height: 10, width: `${ul * 100}%`, background: C.amber, borderRadius: 5 }} />}
              </span>
            )
          })}
        </div>
      </AbsoluteFill>
    </Stage>
  )
}

// ── page-waterfall-wall: every listing card on the marketplace ─────────────
export const WallScene: React.FC = () => {
  const f = useCurrentFrame()
  const card = (i: number) => (
    <Img key={i} src={staticFile(cut(`card${i}`))} style={{ width: 340, height: (340 * 440) / 262, borderRadius: 18, boxShadow: softShadow(3), background: '#fff' }} />
  )
  const cols = [0, 1, 2, 3].map((c) => ({
    items: [0, 1, 2, 3].map((r) => card(r * 4 + ((c + r) % 4))),
    durationInSeconds: [16, 12, 19, 14][c],
    direction: (c % 2 === 1 ? 1 : -1) as 1 | -1,
  }))
  const push = mix(1.0, 1.08, ramp(f, 0, 135, EASE.linear))
  return (
    <AbsoluteFill style={{ background: C.greenDeep }}>
      <AbsoluteFill style={{ transform: `scale(${push})` }}>
        <VerticalTicker columns={cols} backgroundColor={C.greenDeep} tiltDeg={20} perspective={1000} scale={1.2} columnWidth={340} gap={34} maskHeight={220} />
      </AbsoluteFill>
      <Caption lines={[[6, 'Real bales from UK suppliers, priced per piece.']]} end={135} />
    </AbsoluteFill>
  )
}

// ── listing detail: slow push onto title, price and Buy now ────────────────
export const ListingScene: React.FC = () => {
  const f = useCurrentFrame()
  const id = '04-buyer-listing'
  const cam = trackIn([[0, { cx: 960, cy: 420, zoom: 1.22 }], [120, { cx: 1150, cy: 410, zoom: 1.5 }, EASE.swift]], f, 2040)
  return (
    <AbsoluteFill>
      <Page id={id} cam={cam}>
        <Ring b={{ x: 981, y: 451, w: 256, h: 70 }} from={28} />
        <Ring b={{ x: 982, y: 392, w: 115, h: 20 }} from={56} pad={6} />
      </Page>
      <Caption lines={[[4, 'Photos, grade and price per piece on every bale.']]} end={120} side="reseller" />
    </AbsoluteFill>
  )
}

// ── cursor-flyover scenes ──────────────────────────────────────────────────
export const GoLiveScene: React.FC = () => {
  const btn = centre(box('07-supplier-go-live', 'button'))
  return (
    <UIScene side="supplier" dur={120} caption={[[4, 'Suppliers go live from the browser.']]}
      click={{ from: [820, 560], to: btn, move: 22, at: 46 }}
      phases={[
        { from: 0, id: '07-supplier-go-live', keys: flyKeys({ cx: 960, cy: 330, zoom: 1.3 }, btn, 22) },
        { from: 50, id: '08-supplier-live', keys: [[50, { cx: 1150, cy: 360, zoom: 1.6 }], [80, { cx: 960, cy: 430, zoom: 1.3 }, EASE.swift]],
          rings: [{ b: box('08-supplier-live', 'video'), at: 64 }] },
      ]} />
  )
}

export const DiscoverScene: React.FC = () => {
  const card = centre(box('09-buyer-live-now', 'card'))
  return (
    <UIScene side="reseller" dur={120} caption={[[4, 'Resellers find the stream in Live now.'], [50, 'Then watch the bales on camera.']]}
      click={{ from: [1150, 700], to: card, move: 20, at: 44 }}
      phases={[
        { from: 0, id: '09-buyer-live-now', keys: flyKeys({ cx: 960, cy: 470, zoom: 1.2 }, card, 20, 1.6) },
        { from: 48, id: '10-buyer-watching', keys: [[48, { cx: 760, cy: 390, zoom: 1.6 }], [78, { cx: 960, cy: 400, zoom: 1.32 }, EASE.swift]],
          rings: [{ b: box('10-buyer-watching', 'video'), at: 60 }] },
      ]} />
  )
}

export const PresentScene: React.FC = () => {
  const btn = centre(box('08-supplier-live', 'presentHero'))
  return (
    <UIScene side="supplier" dur={120} caption={[[4, 'One click presents the next bale.']]}
      click={{ from: [900, 420], to: btn, move: 20, at: 44 }}
      phases={[
        { from: 0, id: '08-supplier-live', keys: flyKeys({ cx: 960, cy: 520, zoom: 1.28 }, btn, 20) },
        { from: 48, id: '11-supplier-presenting', keys: [[48, { cx: 1300, cy: 690, zoom: 1.7 }], [78, { cx: 1060, cy: 520, zoom: 1.3 }, EASE.swift]],
          rings: [{ b: box('11-supplier-presenting', 'active'), at: 60 }] },
      ]} />
  )
}

// ── scan-bracket-sweep: AI grading reads the bale on camera ────────────────
const ScanOverlay: React.FC<{ b: Box; f: number }> = ({ b, f }) => {
  const s = mix(0.86, 1, ramp(f, 4, 14, EASE.snappy))
  const arms = 34
  const corner = (i: number) => {
    const t = ramp(f, 6 + i * 0.66, 10, EASE.overshoot)
    const L = i % 2 === 0, T = i < 2
    return (
      <div key={i} style={{
        position: 'absolute', width: arms * t, height: arms * t, [L ? 'left' : 'right']: -10, [T ? 'top' : 'bottom']: -10,
        borderColor: C.amber, borderStyle: 'solid', borderWidth: 0,
        [`border${T ? 'Top' : 'Bottom'}Width`]: 5, [`border${L ? 'Left' : 'Right'}Width`]: 5,
        borderRadius: 4,
      } as React.CSSProperties} />
    )
  }
  // five sine passes over t 0.17–0.95 of the scan window, with a pause mid-way
  const T0 = 18, T1 = 86
  const p = clamp01((f - T0) / (T1 - T0))
  const pp = p < 0.44 ? p / 0.88 : p < 0.56 ? 0.5 : (p - 0.12) / 0.88
  const y = b.h * (0.5 - 0.5 * Math.cos(pp * Math.PI * 5))
  const vel = Math.abs(Math.sin(pp * Math.PI * 5))
  const on = f >= T0 && f <= T1
  return (
    <div style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, transform: `scale(${s})` }}>
      {[0, 1, 2, 3].map(corner)}
      {on && (
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 12 }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: y - 60 * vel, height: 60 * vel, background: 'linear-gradient(180deg, transparent, rgba(212,164,58,0.28))' }} />
          <div style={{ position: 'absolute', left: 0, right: 0, top: y - 1, height: 2.4, background: '#fff3c9', boxShadow: `0 0 14px 4px rgba(212,164,58,0.8)` }} />
        </div>
      )}
    </div>
  )
}

export const GradeScene: React.FC = () => {
  const vid = box('13-supplier-grading-capture', 'video')
  const result = { x: 1158, y: 183, w: 356, h: 204 }
  return (
    <UIScene side="supplier" dur={150}
      caption={[[4, 'AI grades the bale on camera.'], [92, 'Grade B confirmed, 90% confidence.']]}
      phases={[
        { from: 0, id: '13-supplier-grading-capture', keys: [[0, { cx: 960, cy: 420, zoom: 1.3 }], [22, { cx: 900, cy: 420, zoom: 1.56 }, EASE.swift]],
          overlay: (f) => <ScanOverlay b={vid} f={f} /> },
        { from: 92, id: '15-supplier-grading-result', keys: [[92, { cx: 1000, cy: 330, zoom: 1.4 }], [114, { cx: 1220, cy: 300, zoom: 1.85 }, EASE.swift]],
          rings: [{ b: result, at: 106 }] },
      ]} />
  )
}

// ── Buy now → checkout → confirmed (one flow, two clicks) ──────────────────
const PhoneMask: React.FC = () => (
  <div style={{ position: 'absolute', left: 764, top: 480, width: 104, height: 24, background: '#fff',
    fontFamily: BODY, fontSize: 14, color: C.ink, lineHeight: '24px', paddingLeft: 4 }}>7700 900123</div>
)
export const CheckoutScene: React.FC = () => {
  const buy = centre(box('12-buyer-item', 'buy'))
  const next = centre(box('17-buyer-checkout', 'next'))
  return (
    <UIScene side="reseller" dur={165}
      caption={[[4, 'One tap on Buy now.'], [46, 'Checkout in one step.'], [104, 'Paid and confirmed.']]}
      click={[{ from: [880, 560], to: buy, move: 16, at: 40, phase: 0 }, { from: [1150, 660], to: next, move: 66, at: 92, phase: 1 }]}
      phases={[
        { from: 0, id: '12-buyer-item', keys: flyKeys({ cx: 960, cy: 400, zoom: 1.32 }, buy, 16, 1.6) },
        { from: 44, id: '17-buyer-checkout', keys: [[44, { cx: 960, cy: 600, zoom: 1.3 }], [64, { cx: 960, cy: 560, zoom: 1.15 }, EASE.swift],
          [68, { cx: 960, cy: 560, zoom: 1.15 }], [88, { cx: 960, cy: 640, zoom: 1.45 }, bezier(0.55, 0, 0.18, 1)]],
          overlay: () => <PhoneMask /> },
        { from: 96, id: '19-buyer-confirmed', keys: [[96, { cx: 960, cy: 430, zoom: 1.75 }], [122, { cx: 960, cy: 380, zoom: 1.5 }, EASE.swift]],
          rings: [{ b: box('19-buyer-confirmed', 'confirmed'), at: 108 }] },
      ]} />
  )
}

// ── crash-zoom-punch: back in the live room, stock lands at 11 ─────────────
export const StockScene: React.FC = () => {
  const f = useCurrentFrame()
  const stock = box('12-buyer-item', 'stock')
  const [sx, sy] = centre(stock)
  const lock = ramp(f, 46, 14, EASE.overshoot)
  const dark = ramp(f, 46, 10, EASE.out)
  const flash = f >= 46 ? Math.max(0, 1 - (f - 46) / 9) : 0
  const call = ramp(f, 62, 14, EASE.snappy)
  const keys: Key[] = [[0, { cx: 1100, cy: 390, zoom: 1.45 }], [30, { cx: 1300, cy: 380, zoom: 1.6 }, EASE.swift],
    [40, { cx: 1300, cy: 380, zoom: 1.54 }, EASE.smooth], [46, { cx: sx, cy: sy, zoom: 2.48 }, EASE.exit],
    [53, { cx: sx, cy: sy, zoom: 2.36 }, EASE.smooth], [59, { cx: sx, cy: sy, zoom: 2.4 }, EASE.smooth],
    [74, { cx: sx + 150, cy: sy, zoom: 2.4 }, EASE.swift]]
  const brackets = (fr: number) => fr >= 46 ? (
    <div style={{ position: 'absolute', left: stock.x - 10, top: stock.y - 8, width: stock.w + 20, height: stock.h + 16,
      boxShadow: `0 0 0 4000px rgba(10,22,16,${0.62 * dark})`, borderRadius: 10 }}>
      {[0, 1, 2, 3].map((i) => {
        const L = i % 2 === 0, T = i < 2, a = 16 * lock
        return <div key={i} style={{ position: 'absolute', width: a, height: a, [L ? 'left' : 'right']: -4, [T ? 'top' : 'bottom']: -4,
          borderColor: C.amber, borderStyle: 'solid', borderWidth: 0, [`border${T ? 'Top' : 'Bottom'}Width`]: 3, [`border${L ? 'Left' : 'Right'}Width`]: 3 } as React.CSSProperties} />
      })}
    </div>
  ) : null
  return (
    <UIScene side="reseller" dur={105}
      caption={[[4, 'Back in the live room, every viewer sees the stock drop.']]}
      phases={[
        { from: 0, id: '12-buyer-item', keys, overlay: brackets },
        { from: 46, id: '19b-buyer-stock-after', keys, overlay: brackets },
      ]}
      screen={() => (
        <>
          {flash > 0 && <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 45%, rgba(255,226,160,${0.5 * flash}), transparent 60%)` }} />}
          {f >= 62 && (
            <div style={{ position: 'absolute', left: 1000, top: 380, opacity: call, transform: `translateX(${mix(40, 0, call)}px)` }}>
              <div style={{ ...Heading, fontSize: 120, lineHeight: 1 }}>12 <span style={{ color: C.amber }}>→</span> 11</div>
              <div style={{ fontFamily: BODY, fontSize: 40, color: C.cream, marginTop: 12 }}>bales left, updated live</div>
            </div>
          )}
        </>
      )} />
  )
}

export const OrdersScene: React.FC = () => {
  const ship = centre(box('20-supplier-new-order', 'ship'))
  return (
    <UIScene side="supplier" dur={135} caption={[[4, 'The supplier ships with one click.'], [88, 'The reseller tracks every order.']]}
      click={{ from: [1000, 600], to: ship, move: 12, at: 36 }}
      phases={[
        { from: 0, id: '20-supplier-new-order', keys: flyKeys({ cx: 960, cy: 400, zoom: 1.32 }, ship, 12) },
        { from: 40, id: '21-supplier-shipped', keys: [[40, { cx: 1250, cy: 290, zoom: 1.7 }], [64, { cx: 900, cy: 320, zoom: 1.45 }, EASE.swift]],
          rings: [{ b: { x: 1414, y: 251, w: 70, h: 22 }, at: 50 }] },
        { from: 88, id: '22-buyer-orders', side: 'reseller', keys: [[88, { cx: 960, cy: 330, zoom: 1.45 }], [112, { cx: 1000, cy: 320, zoom: 1.5 }, EASE.swift]],
          rings: [{ b: { x: 1420, y: 390, w: 70, h: 22 }, at: 96 }] },
      ]} />
  )
}

// ── outro-group-photo-launch ───────────────────────────────────────────────
const SLOTS: { name: string; x: number; y: number; w: number; r: number }[] = [
  { name: 'video', x: 330, y: 230, w: 470, r: -4 },
  { name: 'item', x: 1610, y: 250, w: 290, r: 4 },
  { name: 'grade', x: 1560, y: 820, w: 400, r: -3 },
  { name: 'live', x: 330, y: 820, w: 360, r: 3 },
  { name: 'card6', x: 760, y: 215, w: 190, r: 3 },
  { name: 'card9', x: 1180, y: 215, w: 190, r: -3 },
  { name: 'confirmed', x: 760, y: 935, w: 340, r: -2 },
  { name: 'order', x: 1240, y: 945, w: 420, r: 2 },
]
export const OutroScene: React.FC = () => {
  const f = useCurrentFrame()
  const recede = ramp(f, 42, 10, EASE.smooth)
  const crane = ramp(f, 0, 60, EASE.out)
  const line = ramp(f, 66, 14, EASE.snappy)
  const rule = ramp(f, 58, 12, EASE.out)
  const word = 'VintAI'.split('')
  const stage = ramp(f, 42, 16, EASE.out) * 0.5
  return (
    <Stage>
      <AbsoluteFill style={{ opacity: stage, background: 'radial-gradient(ellipse 38% 46% at 50% 44%, rgba(255,226,160,0.55), transparent 70%)' }} />
      {Array.from({ length: 22 }, (_, i) => {
        const h = (n: number) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x) }
        const life = ramp(f, 44 + h(1) * 30, 60, EASE.linear)
        if (life <= 0 || life >= 1) return null
        const x = 560 + h(2) * 800, y = 620 - life * (120 + h(3) * 160)
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: 3 + h(4) * 4, height: 3 + h(4) * 4, borderRadius: 4,
          background: C.amber, boxShadow: `0 0 10px ${C.amber}`, opacity: Math.sin(life * Math.PI) * 0.85 }} />
      })}
      <AbsoluteFill style={{ transform: `perspective(1600px) rotateX(${mix(4, 0, crane)}deg) scale(${mix(1.06, 1, crane)})` }}>
        <AbsoluteFill style={{ filter: `blur(${recede * 3}px)`, opacity: mix(1, 0.6, recede), transform: `scale(${mix(1, 0.94, recede)})` }}>
          {SLOTS.map((s, i) => {
            const t = ramp(f, 4 + i * 3, 12, bezier(0.34, 1.4, 0.44, 1))
            const ratio = CUTS[s.name].h / CUTS[s.name].w
            const dx = (s.x - 960) * 0.9, dy = (s.y - 540) * 0.9
            return (
              <Img key={s.name} src={staticFile(cut(s.name))} style={{
                position: 'absolute', left: s.x - s.w / 2, top: s.y - (s.w * ratio) / 2, width: s.w, height: s.w * ratio,
                borderRadius: 16, boxShadow: '0 30px 60px rgba(0,0,0,0.45)', opacity: clamp01(t * 3),
                transform: `translate(${mix(dx, 0, t)}px, ${mix(dy, 0, t)}px) rotate(${s.r}deg) scale(${mix(0.6, 1, t)})`,
              }} />
            )
          })}
        </AbsoluteFill>
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
          <div style={{ position: 'relative', display: 'flex', ...Heading, fontSize: 200, lineHeight: 1, textShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
            {word.map((ch, i) => {
              const t = ramp(f, 42 + i * 1.8, 10, EASE.snappy)
              return <span key={i} style={{ display: 'inline-block', color: i >= 4 ? C.amber : C.cream, opacity: t, transform: `translateY(${mix(30, 0, t)}px) scale(${mix(1.3, 1, t)})`, filter: `blur(${mix(8, 0, t)}px)` }}>{ch}</span>
            })}
            
          </div>
          <div style={{ height: 6, width: 360 * rule, background: C.amber, borderRadius: 3, margin: '22px 0 26px' }} />
          <div style={{ fontFamily: HEADING, fontWeight: 700, fontSize: 64, color: C.cream, opacity: line, transform: `translateY(${mix(18, 0, line)}px)` }}>
            Let&rsquo;s build it together.
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    </Stage>
  )
}
