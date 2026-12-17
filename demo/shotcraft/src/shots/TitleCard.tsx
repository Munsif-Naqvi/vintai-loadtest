// Shots 4 and 7: paper-title-card (demos/typography/paper-title-card/PaperTitleCard.tsx).
// Kept from the demo: the word-by-word letterpress (scale 1.28→1 + blur→0, 4f
// stagger, 9f each), exactly one accent word, the accent underline scaleX 16→34,
// the mono sub line at 10→22, and the 8f fade at the tail.
// Changed for VintAI: linen paper with the same warm centre light, Bricolage
// instead of a serif, and the accent carried by colour + weight rather than
// italic (Bricolage has no italic; a synthetic oblique would look wrong).
// Copy is a prop, so one card serves both chapter breaks.
import React from 'react'
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion'
import { C, HEADING, MONO } from '../theme'

export const TITLE_DURATION = 52

type Word = { text: string; accent?: boolean; br?: boolean }
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

const TitleCard: React.FC<{ words: Word[]; accent: string; sub: string; dot?: boolean }> = ({ words, accent, sub, dot }) => {
  const frame = useCurrentFrame()
  const fadeOut = interpolate(frame, [TITLE_DURATION - 8, TITLE_DURATION], [1, 0], clampOpt)
  const underline = interpolate(frame, [16, 34], [0, 1], { ...clampOpt, easing: Easing.bezier(0.3, 0, 0.2, 1) })
  const subT = interpolate(frame, [10, 22], [0, 1], clampOpt)
  // live dot: one soft pulse after it lands
  const pulse = interpolate(frame, [24, 44], [0, 1], clampOpt)

  return (
    <AbsoluteFill
      style={{
        backgroundColor: C.linen,
        justifyContent: 'center',
        alignItems: 'center',
        opacity: fadeOut,
        backgroundImage: 'radial-gradient(1100px 750px at 50% 42%, rgba(255,253,246,0.9), transparent 65%)',
      }}
    >
      <div style={{ textAlign: 'center', maxWidth: 1500 }}>
        <div
          style={{
            fontFamily: HEADING, fontSize: 124, fontWeight: 700, lineHeight: 1.1, color: C.ink, letterSpacing: '-0.035em',
            display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline', columnGap: '0.24em',
          }}
        >
          {words.map((w, i) => {
            const delay = 4 + i * 4
            const t = interpolate(frame, [delay, delay + 9], [0, 1], { ...clampOpt, easing: Easing.bezier(0.2, 0.75, 0.3, 1) })
            return (
              <React.Fragment key={i}>
                <span
                  style={{
                    opacity: t, transform: `scale(${1.28 - 0.28 * t})`, filter: `blur(${(1 - t) * 7}px)`, display: 'inline-block',
                    color: w.accent ? accent : undefined, fontWeight: w.accent ? 800 : undefined,
                  }}
                >
                  {w.accent && dot ? (
                    <span style={{ position: 'relative', display: 'inline-block', width: 34, height: 34, marginRight: 22, verticalAlign: '0.12em' }}>
                      <span style={{ position: 'absolute', inset: 0, borderRadius: 17, background: accent }} />
                      <span style={{ position: 'absolute', inset: 0, borderRadius: 17, background: accent, opacity: 0.35 * (1 - pulse), transform: `scale(${1 + pulse * 1.4})` }} />
                    </span>
                  ) : null}
                  {w.text}
                </span>
                {w.br && <span style={{ flexBasis: '100%', height: 0 }} />}
              </React.Fragment>
            )
          })}
        </div>
        <div style={{ height: 6, width: 220, margin: '40px auto 0', borderRadius: 3, background: accent, transform: `scaleX(${underline})` }} />
        <div style={{ fontFamily: MONO, fontSize: 32, fontWeight: 500, letterSpacing: '0.14em', color: C.ink2, marginTop: 34, opacity: subT, textTransform: 'uppercase' }}>
          {sub}
        </div>
      </div>
    </AbsoluteFill>
  )
}

// Text DSL for the workbench: *accent words*, and " / " forces a line break.
const parseWords = (text: string): Word[] => {
  const out: Word[] = []
  let open = false // inside a *…* phrase
  for (const tok of text.split(/\s+/).filter(Boolean)) {
    if (tok === '/') { if (out.length) out[out.length - 1].br = true; continue }
    const starts: boolean = !open && tok.startsWith('*')
    const ends: boolean = tok.endsWith('*') && (open || tok.length > 1)
    const clean = tok.replace(/^\*|\*$/g, '')
    const prev = out[out.length - 1]
    if (open && prev?.accent && !prev.br) prev.text += ` ${clean}` // one accent phrase = one unit
    else out.push({ text: clean, accent: open || starts || undefined })
    open = (open || starts) && !ends
  }
  return out
}

export const TITLE_CARDS = {
  title1: { text: 'Then suppliers go *live.*', sub: 'Every bale shown on camera', accent: C.live, dot: true },
  title2: { text: 'Like the grade? / *Buy now.*', sub: 'Straight from the live room', accent: C.forest, dot: false },
}

export const TitleCardUnit: React.FC<{ text: string; sub: string; accent: string; dot: boolean }> = ({ text, sub, accent, dot }) => (
  <TitleCard words={parseWords(text)} accent={accent} sub={sub} dot={dot} />
)

export const TitleLive: React.FC = () => <TitleCardUnit {...TITLE_CARDS.title1} />
export const TitleBuy: React.FC = () => <TitleCardUnit {...TITLE_CARDS.title2} />
