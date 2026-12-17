import React from 'react'
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from 'remotion'
import { FlashCut } from './lib/FlashCut'
import * as S from './scenes'

// Storyboard (30fps). Hard cuts throughout; FlashCut marks chapter changes.
export const SHOTS: { name: string; dur: number; el: React.ReactNode; flash?: boolean }[] = [
  { name: 'Brand open', dur: 90, el: <S.OpenScene /> },
  { name: 'Hero: live buy panel', dur: 172, el: <S.HeroScene />, flash: true },
  { name: 'Title: verified suppliers', dur: 55, el: <S.TitleCard words={['Bales', 'from', 'verified', 'suppliers.']} accent={2} dur={55} /> },
  { name: 'Listing wall', dur: 135, el: <S.WallScene /> },
  { name: 'Listing detail', dur: 120, el: <S.ListingScene /> },
  { name: 'Title: go live', dur: 55, el: <S.TitleCard words={['Then', 'go', 'live.']} accent={2} dur={55} /> },
  { name: 'Supplier goes live', dur: 120, el: <S.GoLiveScene /> },
  { name: 'Reseller joins', dur: 120, el: <S.DiscoverScene /> },
  { name: 'Supplier presents', dur: 120, el: <S.PresentScene /> },
  { name: 'AI grading', dur: 150, el: <S.GradeScene /> },
  { name: 'Buy and checkout', dur: 165, el: <S.CheckoutScene /> },
  { name: 'Live stock', dur: 105, el: <S.StockScene /> },
  { name: 'Ship and track', dur: 135, el: <S.OrdersScene /> },
  { name: 'Outro', dur: 150, el: <S.OutroScene />, flash: true },
]
export const START: number[] = []
SHOTS.reduce((acc, s) => { START.push(acc); return acc + s.dur }, 0)
export const TOTAL = SHOTS.reduce((a, s) => a + s.dur, 0)

// Central SFX table (rule S2): [absolute frame, sound, volume]. Whooshes lead
// their move by a few frames; impacts land 2f before the visual peak.
const at = (shot: string, f: number) => START[SHOTS.findIndex((s) => s.name === shot)] + f
export const SFX: [number, string, number][] = [
  [4, 'swish', 0.45],
  [at('Hero: live buy panel', -4), 'whoosh', 0.5], [at('Hero: live buy panel', 38), 'whoosh', 0.45], [at('Hero: live buy panel', 55), 'swish', 0.5],
  [at('Title: verified suppliers', 3), 'swish', 0.5], [at('Listing wall', -2), 'whoosh', 0.5],
  [at('Title: go live', 3), 'swish', 0.5],
  [at('Supplier goes live', 22), 'whoosh', 0.25], [at('Supplier goes live', 46), 'click', 0.9], [at('Supplier goes live', 49), 'swish', 0.4],
  [at('Reseller joins', 20), 'whoosh', 0.25], [at('Reseller joins', 44), 'click', 0.9], [at('Reseller joins', 47), 'swish', 0.4],
  [at('Supplier presents', 20), 'whoosh', 0.25], [at('Supplier presents', 44), 'click', 0.9], [at('Supplier presents', 47), 'swish', 0.4],
  [at('AI grading', 16), 'scan', 0.6], [at('AI grading', 105), 'chime', 0.55],
  [at('Buy and checkout', 16), 'whoosh', 0.25], [at('Buy and checkout', 40), 'click', 0.9], [at('Buy and checkout', 43), 'swish', 0.4],
  [at('Buy and checkout', 92), 'click', 0.9], [at('Buy and checkout', 95), 'swish', 0.4], [at('Buy and checkout', 107), 'chime', 0.45],
  [at('Live stock', 36), 'whoosh', 0.4], [at('Live stock', 44), 'impact', 0.7],
  [at('Ship and track', 36), 'click', 0.9], [at('Ship and track', 86), 'swish', 0.45],
  [at('Outro', -48), 'riser', 0.45], [at('Outro', 4), 'whoosh', 0.45], [at('Outro', 50), 'impact', 0.75], [at('Outro', 58), 'chime', 0.3],
]

// Music bed: "House Vibez" by Lily J (Mixkit Stock Music Free License, no
// attribution needed, commercial use OK), ~123 BPM. Off with --props='{"bgm":false}'.
const BGM_VOL = 0.2
export const PromoV6: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
  <AbsoluteFill style={{ background: '#000' }}>
    {bgm && (
      <Audio src={staticFile('v6/bgm/house-vibez.mp3')} volume={(f) =>
        BGM_VOL * interpolate(f, [0, 20, TOTAL - 60, TOTAL - 4], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    )}
    {SHOTS.map((s, i) => (
      <Sequence key={s.name} name={s.name} from={START[i]} durationInFrames={s.dur}>{s.el}</Sequence>
    ))}
    {SHOTS.map((s, i) => s.flash ? (
      <Sequence key={`flash-${s.name}`} name={`Flash: ${s.name}`} from={START[i] - 4} durationInFrames={10}><FlashCut duration={10} /></Sequence>
    ) : null)}
    {SFX.map(([f, name, vol], i) => (
      <Sequence key={`sfx-${i}`} name={`SFX ${name}`} from={f} durationInFrames={75}>
        <Audio src={staticFile(`v6/sfx/${name}.wav`)} volume={vol} />
      </Sequence>
    ))}
  </AbsoluteFill>
)
