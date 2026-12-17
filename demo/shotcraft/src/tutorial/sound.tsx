// Tutorial sound: a soft click on every tap, a chime when an email
// notification lands, and a quiet bed of calm music (all CC0, Freesound;
// see public/audio/sfx/FREESOUND-CREDITS.md).
import React from 'react'
import { Audio, Sequence, interpolate, staticFile } from 'remotion'
import type { Segment } from './script'
import { OUTPUT_AUDIO_OFFSET_F } from '../sound'

export type Cue = { from: number; dur: number; src: string; volume: number }

const TAP = { src: 'audio/sfx/fs-528561.mp3', peak: 0.005 * 30, volume: 2.2 }
const CHIME = { src: 'audio/sfx/fs-380482.mp3', peak: 0.025 * 30, volume: 0.9 }
const LAND = 10 // frames after the notification starts, when it settles

export const TUT_SFX = (segs: Segment[]): Cue[] => {
  const out: Cue[] = []
  for (const s of segs) {
    if (s.kind !== 'beat') continue
    const b = s.beat
    if (b.tap) {
      const at = s.start + (b.tapAt ?? b.dur - 18)
      out.push({ from: Math.round(at - TAP.peak - OUTPUT_AUDIO_OFFSET_F), dur: 15, src: TAP.src, volume: TAP.volume })
    }
    if (b.notify) {
      const at = s.start + b.notify.at + LAND
      out.push({ from: Math.round(at - CHIME.peak - OUTPUT_AUDIO_OFFSET_F), dur: 30, src: CHIME.src, volume: CHIME.volume })
    }
  }
  return out.filter((c) => c.from >= 0)
}

// "Calm background Music" (107 s, fades out on its own from ~96 s): laid
// end to end every 98 s with a short fade in, faded out at the very end.
const BGM = 'audio/sfx/fs-671900.mp3'
const STRIDE = 98 * 30
const PLAY = 104 * 30
const LEVEL = 0.8

export const TUT_BGM = (segs: Segment[]): React.ReactNode => {
  const total = segs.reduce((a, s) => a + s.dur, 0)
  const n = Math.ceil(total / STRIDE)
  return Array.from({ length: n }, (_, i) => {
    const from = i * STRIDE
    const dur = Math.min(PLAY, total - from)
    return (
      <Sequence key={`bgm${i}`} from={from} durationInFrames={dur} layout="none">
        <Audio
          src={staticFile(BGM)}
          volume={(f) => LEVEL
            * interpolate(f, [0, i === 0 ? 20 : 45], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
            * interpolate(from + f, [total - 60, total - 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
        />
      </Sequence>
    )
  })
}
