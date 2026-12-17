// Mobile-browser tutorials (1080×1920): supplier and reseller guides.
// Captions on top, the phone in the middle, chapter progress at the bottom.
// See guides.ts, script.ts and script-reseller.ts for the beats.
import React from 'react'
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { EASE, mix, ramp } from '../fx/Polish'
import { BODY, C, HEADING, useFontsReady } from '../theme'
import { AddressBar, Page, Phone } from './Phone'
import { buildSegments, type Beat, type Box, type Segment } from './script'
import { STATUS, VH, VW, camAt, focusBoxes, pageY, plan, resolve, scrollAt, segmentAt, state } from './engine'
import { GUIDES, type Guide } from './guides'
import { TUT_SFX, TUT_BGM } from './sound'

export type TutorialProps = { guide?: Guide['key']; chapter?: number; bgm?: boolean }

const FADE = 10

// ------------------------------------------------------------------ screen
const lastStateOf = (b: Beat) => b.swap?.state ?? b.state

const BeatScreen: React.FC<{ g: Guide; seg: Extract<Segment, { kind: 'beat' }>; t: number }> = ({ g, seg, t }) => {
  const { beat, prev, chapter, index } = seg
  const scroll = scrollAt(g, chapter, index, t)
  const layers: React.ReactNode[] = []
  const prevName = prev ? lastStateOf(prev) : null
  if (prevName && prevName !== beat.state && t < FADE) {
    layers.push(<Page key="prev" g={g} name={prevName} scroll={plan(g, chapter, index - 1).target} />)
  }
  const inK = prevName && prevName !== beat.state ? ramp(t, 0, FADE, EASE.out) : 1
  layers.push(<Page key="cur" g={g} name={beat.state} scroll={scroll} opacity={inK} />)
  if (beat.swap && t >= beat.swap.at) {
    layers.push(<Page key="swap" g={g} name={beat.swap.state} scroll={scroll} opacity={ramp(t, beat.swap.at, 8, EASE.out)} />)
  }
  const tapAt = beat.tapAt ?? beat.dur - 18
  const focusEnd = beat.dur
  const fk = ramp(t, 8, 12, EASE.out) * (1 - ramp(t, focusEnd - 4, 8, EASE.swift))
  return (
    <>
      {layers}
      {beat.focus !== undefined && fk > 0.001 && <Focus boxes={focusBoxes(g, beat)} scroll={scroll} k={fk} />}
      {beat.tap && <Tap box={resolve(g, beat.tap, beat.state)} scroll={scroll} t={t - tapAt} />}
    </>
  )
}

const PAD = 6
const Focus: React.FC<{ boxes: Box[]; scroll: number; k: number }> = ({ boxes, scroll, k }) => (
  <svg width={VW} height={VH} style={{ position: 'absolute', inset: 0 }}>
    <defs>
      <mask id="holes">
        <rect width={VW} height={VH} fill="white" />
        {boxes.map((b, i) => <rect key={i} x={b.x - PAD} y={pageY(b, scroll) - scroll - PAD} width={b.w + PAD * 2} height={b.h + PAD * 2} rx={12} fill="black" />)}
      </mask>
    </defs>
    <rect width={VW} height={VH} fill={C.ink} opacity={0.26 * k} mask="url(#holes)" />
    {boxes.map((b, i) => (
      <rect key={i} x={b.x - PAD} y={pageY(b, scroll) - scroll - PAD} width={b.w + PAD * 2} height={b.h + PAD * 2} rx={12} fill="none" stroke={C.gold} strokeWidth={2.5} opacity={k} />
    ))}
  </svg>
)

// A soft finger tap: appears, presses at t=0, ripples out.
const Tap: React.FC<{ box: Box; scroll: number; t: number }> = ({ box, scroll, t }) => {
  if (t < -12 || t > 16) return null
  const x = box.x + box.w / 2
  const y = pageY(box, scroll) + box.h / 2 - scroll
  const show = ramp(t, -12, 8, EASE.out) * (1 - ramp(t, 8, 8, EASE.swift))
  const press = t < 0 ? mix(1, 0.82, ramp(t, -4, 4, EASE.swift)) : mix(0.82, 1, ramp(t, 0, 6, EASE.out))
  const ring = ramp(t, 0, 14, EASE.out)
  return (
    <div style={{ position: 'absolute', left: x, top: y, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: -22, top: -22, width: 44, height: 44, borderRadius: 22, border: `2px solid ${C.forest}`, opacity: (1 - ring) * 0.7 * (t >= 0 ? 1 : 0), transform: `scale(${1 + ring * 1.1})` }} />
      <div style={{ position: 'absolute', left: -18, top: -18, width: 36, height: 36, borderRadius: 18, background: 'rgba(30,77,54,0.30)', border: '2px solid rgba(255,255,255,0.9)', boxShadow: '0 2px 8px rgba(19,32,26,0.25)', opacity: show, transform: `scale(${press})` }} />
    </div>
  )
}

// ------------------------------------------------------------------ notification

const Notification: React.FC<{ g: Guide; kind: string; t: number; hold: number }> = ({ g, kind, t, hold }) => {
  if (t < 0 || t > hold + 20) return null
  const inK = ramp(t, 0, 16, EASE.overshoot)
  const outK = ramp(t, hold, 14, EASE.exit)
  const y = mix(-140, 8, inK) + mix(0, -150, outK)
  const n = g.notes[kind]
  if (!n) throw new Error(`No note ${kind}`)
  return (
    <div style={{ position: 'absolute', left: 8, right: 8, top: y, borderRadius: 18, background: 'rgba(250,250,248,0.97)', boxShadow: '0 10px 30px rgba(19,32,26,0.28), 0 0 0 1px rgba(19,32,26,0.06)', padding: '11px 13px 12px', display: 'flex', gap: 11, fontFamily: BODY }}>
      <div style={{ width: 38, height: 38, borderRadius: 10, background: '#2F6FDE', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="1" width="20" height="14" rx="2.5" fill="white" /><path d="M2 2.5l9 6.5 9-6.5" fill="none" stroke="#2F6FDE" strokeWidth="1.8" strokeLinejoin="round" /></svg>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#6B726E' }}>
          <span style={{ letterSpacing: 0.2 }}>MAIL</span><span>now</span>
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, color: C.ink, marginTop: 1 }}>VintAI · {n.title}</div>
        <div style={{ fontSize: 13.5, lineHeight: 1.3, color: C.ink2, marginTop: 2 }}>{n.body}</div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ framing
const CaptionArea: React.FC<{ chapterLabel: string | null; text: string; k: number; tagK: number }> = ({ chapterLabel, text, k, tagK }) => (
  <>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 380, background: `linear-gradient(${C.linen} 0, ${C.linen} 318px, rgba(246,246,242,0) 380px)` }} />
    {chapterLabel && (
      <div style={{ position: 'absolute', top: 64, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: tagK }}>
        <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: 32, color: C.forest, background: C.forestTint, borderRadius: 40, padding: '8px 26px', letterSpacing: 0.2 }}>{chapterLabel}</div>
      </div>
    )}
    <div style={{ position: 'absolute', top: 138, left: 60, right: 60, height: 190, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: 58, lineHeight: 1.16, color: C.ink, letterSpacing: -0.4, opacity: k, transform: `translateY(${(1 - k) * 14}px)`, textWrap: 'balance' as never }}>{text}</div>
    </div>
  </>
)

const Progress: React.FC<{ g: Guide; chapter: number; frac: number; k: number; only?: number }> = ({ g, chapter, frac, k, only }) => {
  const chs = only === undefined ? g.chapters.map((c, i) => ({ c, i })) : [{ c: g.chapters[only], i: only }]
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 1720, height: 200, background: `linear-gradient(rgba(246,246,242,0) 0, ${C.linen} 50px)`, opacity: k }}>
      <div style={{ position: 'absolute', top: 76, left: 90, right: 90, display: 'flex', gap: 24 }}>
        {chs.map(({ c, i }) => {
          const fill = i < chapter ? 1 : i > chapter ? 0 : frac
          const active = i === chapter
          return (
            <div key={c.key} style={{ flex: 1 }}>
              <div style={{ height: 8, borderRadius: 4, background: C.border, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${fill * 100}%`, background: C.forest }} />
              </div>
              <div style={{ marginTop: 14, fontFamily: BODY, fontSize: 32, fontWeight: active ? 700 : 500, color: active ? C.ink : '#8A918D', textAlign: 'center' }}>{c.short}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const Wordmark: React.FC<{ size: number }> = ({ size }) => (
  <span style={{ fontFamily: HEADING, fontWeight: 800, fontSize: size, letterSpacing: -size * 0.03, color: C.ink }}>Vint<span style={{ color: C.gold }}>AI</span></span>
)

const ChapterCard: React.FC<{ g: Guide; chapter: number; t: number; dur: number }> = ({ g, chapter, t, dur }) => {
  const ch = g.chapters[chapter]
  const k = ramp(t, 0, 12, EASE.out) * (1 - ramp(t, dur - 12, 12, EASE.swift))
  return (
    <AbsoluteFill style={{ background: C.linen, opacity: k, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 860, transform: `translateY(${(1 - ramp(t, 0, 18, EASE.out)) * 24}px)` }}>
        <div style={{ fontFamily: BODY, fontSize: 36, fontWeight: 600, color: C.goldInk, letterSpacing: 1.5 }}>CHAPTER {ch.number} OF {g.chapters.length}</div>
        <div style={{ fontFamily: HEADING, fontSize: 120, fontWeight: 800, color: C.ink, letterSpacing: -3, lineHeight: 1.02, marginTop: 18 }}>{ch.title}</div>
        <div style={{ height: 6, width: 120, background: C.gold, borderRadius: 3, margin: '46px 0 42px' }} />
        {ch.points.map((p, i) => (
          <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 26, marginTop: 24, opacity: ramp(t, 14 + i * 7, 12, EASE.out) }}>
            <div style={{ width: 52, height: 52, borderRadius: 26, background: C.forest, color: C.white, fontFamily: BODY, fontWeight: 700, fontSize: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</div>
            <div style={{ fontFamily: BODY, fontSize: 50, fontWeight: 500, color: C.ink }}>{p}</div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  )
}

const Outro: React.FC<{ g: Guide; t: number; dur: number; only?: number }> = ({ g, t, dur, only }) => {
  const CHAPTERS = g.chapters
  const k = ramp(t, 0, 14, EASE.out) * (1 - ramp(t, dur - 14, 14, EASE.swift))
  const lines = only === undefined
    ? g.recap
    : [CHAPTERS[only + 1] ? `Next: ${CHAPTERS[only + 1].title}` : 'You’ve covered the whole guide.']
  return (
    <AbsoluteFill style={{ background: C.linen, opacity: k, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', transform: `translateY(${(1 - ramp(t, 0, 20, EASE.out)) * 20}px)` }}>
        <Wordmark size={150} />
        <div style={{ fontFamily: HEADING, fontWeight: 700, fontSize: 76, color: C.ink, letterSpacing: -1.5, marginTop: 40 }}>{only === undefined ? g.ready : `That’s ${CHAPTERS[only].title.toLowerCase()}.`}</div>
        <div style={{ marginTop: 50 }}>
          {lines.map((l, i) => (
            <div key={l} style={{ fontFamily: BODY, fontSize: 46, color: C.ink2, marginTop: 16, opacity: ramp(t, 16 + i * 6, 12, EASE.out) }}>{l}</div>
          ))}
        </div>
        <div style={{ fontFamily: BODY, fontSize: 38, color: C.forest, fontWeight: 600, marginTop: 80, opacity: ramp(t, 40, 14, EASE.out) }}>Open VintAI in your phone’s browser, any time.</div>
      </div>
    </AbsoluteFill>
  )
}

// ------------------------------------------------------------------ main
const INTRO_URL = 'VintAI'

export const Tutorial: React.FC<TutorialProps> = ({ guide = 'supplier', chapter: only, bgm = true }) => {
  useFontsReady()
  const g = GUIDES[guide]
  const CHAPTERS = g.chapters
  const frame = useCurrentFrame()
  const segs = buildSegments(g.chapters, only)
  const seg = segmentAt(segs, frame)
  const t = frame - seg.start
  const cam = camAt(g, seg, frame)

  // Caption: text and its fade between beats.
  let caption = ''
  let capK = 1
  let chapterIdx = 0
  let frac = 0
  if (seg.kind === 'beat') {
    chapterIdx = seg.chapter
    caption = seg.beat.caption
    const changed = !seg.prev || seg.prev.caption !== seg.beat.caption
    capK = changed ? ramp(t, 2, 12, EASE.out) : 1
    const next = segs[segs.indexOf(seg) + 1]
    if (next && (next.kind !== 'beat' || next.beat.caption !== seg.beat.caption)) capK *= 1 - ramp(t, seg.dur - 6, 6, EASE.swift)
    const beats = CHAPTERS[seg.chapter].beats
    const total = beats.reduce((a, b) => a + b.dur, 0)
    const before = beats.slice(0, seg.index).reduce((a, b) => a + b.dur, 0)
    frac = (before + t) / total
  }

  // Address bar: load bar when the page changes.
  let load = 0
  if (seg.kind === 'beat' && seg.prev) {
    const a = state(g, lastStateOf(seg.prev)), b = state(g, seg.beat.state)
    if (!b.view && !a.view && a.url !== b.url) load = ramp(t, 0, 16, EASE.out) * 0.999
  }

  let screen: React.ReactNode = null
  let over: React.ReactNode = null
  let address = <AddressBar text={INTRO_URL} load={load} />
  let phoneK = 1
  if (seg.kind === 'beat') {
    screen = <BeatScreen g={g} seg={seg} t={t} />
    if (seg.beat.notify) over = <Notification g={g} kind={seg.beat.notify.kind} t={t - seg.beat.notify.at} hold={seg.beat.notify.hold ?? 110} />
  } else if (seg.kind === 'intro') {
    const typed = Math.floor(interpolate(t, [70, 100], [0, INTRO_URL.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))
    const loaded = t >= 112
    address = <AddressBar text={INTRO_URL.slice(0, typed)} caret={!loaded && t >= 60 && Math.floor(t / 8) % 2 === 0} load={loaded ? ramp(t, 112, 18, EASE.out) * 0.999 : 0} />
    screen = (
      <>
        <div style={{ position: 'absolute', inset: 0, background: '#F4F4F1' }} />
        {loaded && <Page g={g} name={g.introState} scroll={0} opacity={ramp(t, 118, 12, EASE.out)} />}
      </>
    )
    phoneK = ramp(t, 20, 26, EASE.out)
  }

  // Intro captions.
  let introCap = ''
  let introK = 0
  if (seg.kind === 'intro') {
    introCap = t < 150 ? 'No app to install. Open VintAI in your phone’s browser.' : 'A VintAI app is on its way. Until then, everything works right here.'
    introK = t < 150 ? ramp(t, 30, 14, EASE.out) * (1 - ramp(t, 142, 8, EASE.swift)) : ramp(t, 152, 14, EASE.out) * (1 - ramp(t, seg.dur - 10, 10, EASE.swift))
  }

  const showPhone = seg.kind === 'beat' || seg.kind === 'intro'
  const chapterLabel = seg.kind === 'beat' ? `${CHAPTERS[seg.chapter].number} · ${CHAPTERS[seg.chapter].title}` : null

  return (
    <AbsoluteFill style={{ background: C.linen }}>
      {showPhone && (
        <AbsoluteFill style={{ transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.z})`, transformOrigin: '0 0', opacity: phoneK }}>
          <div style={{ position: 'absolute', inset: 0, transform: `translateY(${(1 - phoneK) * 80}px)` }}>
            <Phone address={address} screen={screen} over={over} />
          </div>
        </AbsoluteFill>
      )}
      {seg.kind === 'beat' && <CaptionArea chapterLabel={chapterLabel} text={caption} k={capK} tagK={1} />}
      {seg.kind === 'beat' && <Progress g={g} chapter={only === undefined ? chapterIdx : chapterIdx} frac={frac} k={1} only={only} />}
      {seg.kind === 'intro' && (
        <>
          <CaptionArea chapterLabel={null} text={introCap} k={introK} tagK={0} />
          <div style={{ position: 'absolute', top: 48, left: 0, right: 0, textAlign: 'center', opacity: ramp(t, 0, 14, EASE.out) }}>
            <Wordmark size={64} />
            <span style={{ fontFamily: BODY, fontSize: 40, color: C.ink2, marginLeft: 18, fontWeight: 500 }}>{g.label}</span>
          </div>
        </>
      )}
      {seg.kind === 'card' && <ChapterCard g={g} chapter={seg.chapter} t={t} dur={seg.dur} />}
      {seg.kind === 'outro' && <Outro g={g} t={t} dur={seg.dur} only={only} />}
      {TUT_SFX(segs).map((s, i) => (
        <Sequence key={i} from={s.from} durationInFrames={s.dur} layout="none">
          <Audio src={staticFile(s.src)} volume={s.volume} />
        </Sequence>
      ))}
      {bgm && TUT_BGM(segs)}
    </AbsoluteFill>
  )
}

export const tutorialDuration = (guide: Guide['key'], chapter?: number) => buildSegments(GUIDES[guide].chapters, chapter).reduce((a, s) => a + s.dur, 0)
export { STATUS }
