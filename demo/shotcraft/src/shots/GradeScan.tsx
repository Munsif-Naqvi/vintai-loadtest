// Shot 6: scanline-annotate-focus (demos/effects/scanline-annotate-focus/ScanlineAnnotateFocus.tsx).
// Kept from the demo: the strictly linear scanline (6→80) with its "read" wash,
// dot grid and side cursors; triggers fire when the line passes a box's lower
// edge (≥4f apart); spring-in corner brackets (damping 15) with a late arm,
// focus flash, wipe-out machine tags typed at ~2 chars/frame; the status row
// above the window that flips to a verdict; the 1.000→1.035 push.
// Changed for VintAI: the analysed surface is the supplier's live camera feed
// (the leather bale, cover-cropped like the app's 3:2 video), the machine
// colour is VintAI's grading green, the five checks are the grading points,
// and the hold ends with the real AI verification card (watch-ai.png) dropping
// into its slot on the feed, the way the buyer sees it.
import React from 'react'
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion'
import { EASE, ramp, softShadow } from '../fx/Polish'
import { alpha, springAt } from '../fx/Look'
import { C, MONO } from '../theme'
import layout from '../live-layout.json'

export const GRADE_DURATION = 150

const MACHINE = C.machine
const TAG_BG = C.machineDeep

// Feed window (frame coords). 3:2 like the app's video (720×480 → 1050×700).
const WW = 1050
const WH = 700
const WX = (1920 - WW) / 2
const WY = 168
const K = WW / layout.watch.video.w // app px → window px

const SCAN0 = 6
const SCAN1 = 80
const Y0 = -20
const Y1 = 720
const scanY = (f: number) => Y0 + (Y1 - Y0) * Math.min(1, Math.max(0, (f - SCAN0) / (SCAN1 - SCAN0)))
const frameAtY = (y: number) => SCAN0 + ((y - Y0) / (Y1 - Y0)) * (SCAN1 - SCAN0)

type Tag = 'right' | 'left' | 'above'
type Target = { key: string; x: number; y: number; w: number; h: number; head: string; detail: string; tag: Tag; ft: number }
const TARGETS: Target[] = (() => {
  const ts: Target[] = [
    { key: 'collar', x: 395, y: 12, w: 240, h: 152, head: 'COLLAR', detail: 'intact', tag: 'right', ft: 0 },
    { key: 'hardware', x: 704, y: 214, w: 154, h: 178, head: 'ZIPS', detail: 'working', tag: 'right', ft: 0 },
    { key: 'elbows', x: 790, y: 400, w: 120, h: 130, head: 'ELBOWS', detail: 'creasing', tag: 'right', ft: 0 },
    { key: 'pockets', x: 300, y: 410, w: 176, h: 176, head: 'POCKETS', detail: 'no tears', tag: 'left', ft: 0 },
    { key: 'cuffs', x: 112, y: 596, w: 150, h: 100, head: 'CUFFS', detail: 'light scuffs', tag: 'right', ft: 0 },
  ]
  let prev = -99
  for (const t of [...ts].sort((a, b) => a.y + a.h - (b.y + b.h))) {
    t.ft = Math.max(frameAtY(t.y + t.h), prev + 4)
    prev = t.ft
  }
  return ts
})()
const LAST_FIRE = Math.max(...TARGETS.map((t) => t.ft))
const DROP = 94

const Bracket: React.FC<{ t: Target; frame: number }> = ({ t, frame }) => {
  const f = frame - t.ft
  if (f < 0) return null
  const s = springAt(frame, t.ft, { damping: 15, stiffness: 210 })
  const pad = 76 * (1 - s)
  const op = Math.min(1, f / 3)
  const arm = 40 - 14 * ramp(frame, t.ft + 3, 12, EASE.out)
  const flash = ramp(frame, t.ft + 3, 3, EASE.out) * (1 - ramp(frame, t.ft + 6, 12, EASE.out))
  const x = t.x - pad, y = t.y - pad, w = t.w + pad * 2, h = t.h + pad * 2
  const d = [
    `M${x} ${y + arm}V${y}H${x + arm}`,
    `M${x + w - arm} ${y}H${x + w}V${y + arm}`,
    `M${x + w} ${y + h - arm}V${y + h}H${x + w - arm}`,
    `M${x + arm} ${y + h}H${x}V${y + h - arm}`,
  ].join('')
  return (
    <>
      <div style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h, borderRadius: 6, background: alpha(MACHINE, 0.12 * flash), boxShadow: `inset 0 0 0 2px ${alpha(MACHINE, 0.5 * flash)}` }} />
      <svg width={WW} height={WH} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', opacity: op }}>
        <path d={d} fill="none" stroke={MACHINE} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 1px 2px ${alpha('#000000', 0.35)})` }} />
      </svg>
    </>
  )
}

const TAG_H = 50
const CHAR_W = 0.6 * 32
const tagWidth = (t: Target) => Math.round((t.head.length + 3 + t.detail.length) * CHAR_W + 34)

const Label: React.FC<{ t: Target; frame: number }> = ({ t, frame }) => {
  const s0 = t.ft + 5
  if (frame < s0) return null
  const rise = ramp(frame, s0, 12, EASE.out)
  const pop = ramp(frame, s0, 4, EASE.out)
  const full = `${t.head} · ${t.detail}`
  const typedF = Math.min(full.length, (frame - s0) * 2.2 + 1)
  const typed = Math.floor(typedF)
  const w = tagWidth(t)
  const wNow = Math.min(w, typedF * CHAR_W + 34)
  const typing = typed < full.length
  let x = t.x + t.w + 16
  let y = t.y + (t.h - TAG_H) / 2
  if (t.tag === 'left') x = t.x - 16 - w
  if (t.tag === 'above') { x = t.x; y = t.y - TAG_H - 10 }
  const head = full.slice(0, Math.min(typed, t.head.length))
  const rest = typed > t.head.length ? full.slice(t.head.length, typed) : ''
  return (
    <div style={{
      position: 'absolute', left: t.tag === 'left' ? x + w - wNow : x, top: y, width: wNow, height: TAG_H, borderRadius: 10, background: TAG_BG,
      boxShadow: `0 10px 22px -10px ${alpha('#052e16', 0.6)}, inset 0 1px 0 rgba(255,255,255,0.22)`,
      opacity: pop, overflow: 'hidden', transform: `translateY(${((1 - rise) * 8).toFixed(2)}px)`,
      display: 'flex', alignItems: 'center', paddingLeft: 17, boxSizing: 'border-box',
      font: `600 32px ${MONO}`, whiteSpace: 'pre', color: '#ffffff',
    }}>
      <span style={{ fontWeight: 600 }}>{head}</span>
      <span style={{ color: 'rgba(255,255,255,0.8)', fontWeight: 400 }}>{rest}</span>
      {typing && <span style={{ display: 'inline-block', width: 13, height: 28, marginLeft: 2, background: 'rgba(255,255,255,0.85)' }} />}
    </div>
  )
}

export const GradeScan: React.FC = () => {
  const frame = useCurrentFrame()
  const ly = scanY(frame)
  const lineOn = ramp(frame, SCAN0 - 4, 5, EASE.out) * (1 - ramp(frame, SCAN1, 8, EASE.exit))
  const fired = TARGETS.filter((t) => frame >= t.ft).length
  const done = ramp(frame, LAST_FIRE + 8, 8, EASE.out)
  const push = 1 + 0.035 * ramp(frame, 0, GRADE_DURATION, EASE.swift)
  const statusIn = ramp(frame, 0, 10, EASE.out)
  const scanProg = Math.min(1, Math.max(0, (frame - SCAN0) / (SCAN1 - SCAN0)))
  const fadeIn = ramp(frame, 0, 6, EASE.out)

  // AI card drop into its slot (app: video + 12px), at app scale × K
  const ai = layout.watch.ai
  const aiX = (ai.x - layout.watch.video.x) * K
  const aiY = (ai.y - layout.watch.video.y) * K
  const drop = springAt(frame, DROP, { damping: 16, stiffness: 190 })
  const dropOp = ramp(frame, DROP, 5, EASE.out)
  const dropFlash = ramp(frame, DROP + 4, 3, EASE.out) * (1 - ramp(frame, DROP + 7, 14, EASE.out))
  const AI_S = 1.2 // a touch larger than the app slot so the card reads at 1080p

  return (
    <AbsoluteFill style={{ background: `radial-gradient(1400px 900px at 50% 40%, #FBFBF8, ${C.linen} 60%, #ECEBE5)`, opacity: fadeIn }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push.toFixed(5)})`, transformOrigin: '50% 50%' }}>
        {/* status row */}
        <div style={{ position: 'absolute', left: WX - 40, top: 92, width: WW + 80, height: 48, opacity: statusIn, font: `600 32px ${MONO}`, color: C.ink, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
          <div style={{ width: 14, height: 14, borderRadius: 7, marginRight: 16, background: done > 0.5 ? TAG_BG : alpha(TAG_BG, 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(frame / 3))), boxShadow: `0 0 0 6px ${alpha(MACHINE, 0.16)}` }} />
          <span style={{ color: done > 0.5 ? TAG_BG : C.ink, letterSpacing: '0.03em' }}>{done > 0.5 ? 'GRADE B · MATCHES DECLARED' : 'VINTAI GRADING'}</span>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 20 }}>
            <div style={{ width: 140, height: 6, borderRadius: 3, background: alpha(C.ink, 0.1), overflow: 'hidden' }}>
              <div style={{ width: `${(scanProg * 100).toFixed(2)}%`, height: '100%', background: TAG_BG, borderRadius: 3 }} />
            </div>
            <span style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '0.04em' }}>
              <span style={{ color: C.ink2, fontWeight: 500 }}>CHECKS </span>
              <span style={{ color: fired === TARGETS.length ? TAG_BG : C.ink }}>{String(fired).padStart(2, '0')}</span>
              <span style={{ color: C.ink2 }}> / {String(TARGETS.length).padStart(2, '0')}</span>
            </span>
          </div>
        </div>

        {/* feed window */}
        <div style={{ position: 'absolute', left: WX, top: WY, width: WW, height: WH, borderRadius: 22, overflow: 'hidden', background: '#EEEEEC', boxShadow: `${softShadow(30, { strength: 1 })}, 0 0 0 1px ${alpha(C.ink, 0.08)}` }}>
          <Img src={staticFile('textures/camera-front.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          {/* LIVE badge on the feed */}
          <div style={{ position: 'absolute', right: 20, top: 20, height: 34, padding: '0 14px', borderRadius: 17, background: C.live, color: '#fff', display: 'flex', alignItems: 'center', gap: 8, font: `600 18px ${MONO}`, letterSpacing: '0.08em' }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: '#fff', opacity: 0.6 + 0.4 * Math.sin(frame / 4) }} /> LIVE
          </div>
          {lineOn > 0.01 && (
            <>
              <div style={{ position: 'absolute', left: 0, width: WW, top: ly - 140, height: 140, opacity: lineOn, background: `linear-gradient(180deg, ${alpha(MACHINE, 0)} 0%, ${alpha(MACHINE, 0.07)} 60%, ${alpha(MACHINE, 0.18)} 100%)` }} />
              <div style={{
                position: 'absolute', left: 0, width: WW, top: ly - 90, height: 90, opacity: lineOn * 0.8,
                backgroundImage: `radial-gradient(circle, ${alpha(MACHINE, 0.6)} 1.3px, transparent 1.9px)`, backgroundSize: '18px 18px',
                WebkitMaskImage: 'linear-gradient(180deg, transparent, #000)', maskImage: 'linear-gradient(180deg, transparent, #000)',
              }} />
              <div style={{ position: 'absolute', left: 0, width: WW, top: ly - 1.5, height: 3, opacity: lineOn, background: MACHINE, boxShadow: `0 0 10px ${alpha(MACHINE, 0.6)}, 0 0 28px ${alpha(MACHINE, 0.35)}` }} />
            </>
          )}
        </div>

        {lineOn > 0.01 && (
          <div style={{ opacity: lineOn }}>
            <svg width={22} height={26} viewBox="0 0 22 26" style={{ position: 'absolute', left: WX - 30, top: WY + ly - 13 }}>
              <path d="M2 2 L20 13 L2 24 Z" fill={TAG_BG} />
            </svg>
            <svg width={22} height={26} viewBox="0 0 22 26" style={{ position: 'absolute', left: WX + WW + 8, top: WY + ly - 13 }}>
              <path d="M20 2 L2 13 L20 24 Z" fill={TAG_BG} />
            </svg>
          </div>
        )}

        <div style={{ position: 'absolute', left: WX, top: WY, width: WW, height: WH }}>
          <div>
            {TARGETS.map((t) => <Bracket key={t.key} t={t} frame={frame} />)}
            {TARGETS.map((t) => <Label key={t.key} t={t} frame={frame} />)}
          </div>
          {frame >= DROP && (
            <div style={{
              position: 'absolute', left: aiX, top: aiY, width: ai.w * K * AI_S, height: ai.h * K * AI_S, borderRadius: 12 * K * AI_S, overflow: 'hidden', opacity: dropOp,
              transform: `translateY(${((1 - drop) * -40).toFixed(2)}px) scale(${(1.06 - 0.06 * drop).toFixed(4)})`, transformOrigin: '50% 0%',
              boxShadow: `0 24px 60px -20px rgba(0,0,0,0.6), 0 0 0 ${(3 * dropFlash).toFixed(2)}px ${alpha(MACHINE, 0.8 * dropFlash)}`,
            }}>
              <Img src={staticFile('textures/watch-ai.png')} style={{ width: '100%', height: '100%' }} />
            </div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  )
}
