// Sound timeline (references/sound-design.md). One table, derived from SHOTS,
// shared by Main and the workbench. Each cue names the frame its *peak* should
// land on; sfxFrom() subtracts the file's own peak lag (measured, 10ms RMS) and
// the output-track offset measured on this render pipeline.
import { SHOTS } from './timeline'

// Remotion 4.0.484 + AAC 48 kHz mp4. Re-measure if any of those change (§4.6).
export const OUTPUT_AUDIO_OFFSET_F = 1.28

// Energy-peak lag of each file, in frames @30fps (measured on the downloaded previews).
const PEAK_F: Record<string, number> = {
  'fs-457463.mp3': 3.9, // small flashlight click (lamp on)
  'fs-571581.mp3': 3.3, // playing card slide
  'fs-687105.mp3': 5.7, // mouse button click
  'fs-719636.mp3': 2.4, // bamboo whoosh, fast
  'fs-812745.mp3': 8.4, // cinematic impact
  'fs-84322.mp3': 15.0, // card flip on a table
  'fs-855844.mp3': 4.2, // bamboo whoosh, long
  'fs-859482.mp3': 68.4, // subtle cinematic riser
  'fs-859535.mp3': 61.8, // scanner sweep
  'fs-872341.mp3': 0, // short mechanical click
  'fs-877978.mp3': 9.0, // airy pass-by whoosh
  'fs-878247.mp3': 0, // tiny glass ping
  'fs-878614.mp3': 3.9, // gem sparkle (glass)
  'fs-879272.mp3': 0.3, // low thud
}

// Master gain: the first render measured -20.7 LUFS / -3.6 dBTP with BGM; x1.35
// (+2.6 dB) brings it to about -18 LUFS with ~1 dB of true-peak headroom.
export const MASTER = 1.35

export type Sfx = { from: number; src: string; volume: number; durationInFrames?: number; note: string }

const sfx = (peakFrame: number, file: string, volume: number, note: string, durationInFrames?: number): Sfx => ({
  from: Math.max(0, Math.round(peakFrame - (PEAK_F[file] ?? 0) - OUTPUT_AUDIO_OFFSET_F)),
  src: `audio/sfx/${file}`,
  volume: +(volume * MASTER).toFixed(3),
  note,
  durationInFrames,
})

const S = SHOTS

// deck deal: per-card cue (DeckDeal.tsx) — sound the first 10 cards on landing,
// alternating two real card samples with a falling level, then hand the rest to one swoosh.
const DEAL_CUE = (k: number) => 36 + 4 * k - 0.0458 * k * (k - 1)
const dealCards: Sfx[] = Array.from({ length: 10 }, (_, k) =>
  sfx(S.deal.from + DEAL_CUE(k) + 9, k % 2 ? 'fs-571581.mp3' : 'fs-84322.mp3', +((k % 2 ? 1.5 : 0.75) * (1 - k * 0.05)).toFixed(3), `deal card ${k + 1} lands`),
)

// grading: each check fires when the scanline crosses its box's lower edge (GradeScan.tsx).
const GRADE_FIRES = [24, 47, 61, 67, 78]

// orders: rows land at cue + 12 (OrdersEmbed.tsx).
const ORDER_LANDS = [24, 33, 41, 48, 54, 59]

export const SFX: Sfx[] = [
  // open
  sfx(S.open.from + 8, 'fs-855844.mp3', 0.22, 'crosshair draws in'),
  sfx(S.open.from + 37, 'fs-879272.mp3', 0.32, 'last glyph of the wordmark presses in'),
  sfx(S.open.from + 101, 'fs-719636.mp3', 0.24, 'wordmark lifts out'),
  // hero
  sfx(S.hero.from + 2, 'fs-457463.mp3', 0.8, 'lamp switches on'),
  sfx(S.hero.from + 50, 'fs-877978.mp3', 0.32, 'camera pushes in on the bale'),
  sfx(S.hero.from + 70, 'fs-878247.mp3', 0.28, 'gold beam first lap'),
  sfx(S.hero.from + 92, 'fs-878614.mp3', 0.2, 'beam second lap'),
  sfx(S.hero.from + 142, 'fs-879272.mp3', 0.36, 'bale reseats in its slot'),
  // deal
  sfx(S.deal.from + 4, 'fs-855844.mp3', 0.22, 'orbit round the pile'),
  ...dealCards,
  sfx(S.deal.from + 80, 'fs-877978.mp3', 0.3, 'last cards fly in; camera rises'),
  sfx(S.deal.from + 104, 'fs-719636.mp3', 0.16, 'title rises'),
  // title1 — the BGM drop lands here; only a light ping on "live."
  sfx(S.title1.from + 25, 'fs-878247.mp3', 0.24, '"live." presses in'),
  // live
  sfx(S.live.from + 6, 'fs-877978.mp3', 0.28, 'push into the live room'),
  // grade
  sfx(S.grade.from + 62, 'fs-859535.mp3', 0.42, 'scanline sweep'),
  ...GRADE_FIRES.map((f, i) => sfx(S.grade.from + f, 'fs-872341.mp3', i % 2 ? 0.26 : 0.32, `check ${i + 1} locks`)),
  sfx(S.grade.from + 98, 'fs-879272.mp3', 0.34, 'AI card drops into its slot'),
  sfx(S.grade.from + 100, 'fs-878614.mp3', 0.26, 'AI card verified'),
  // title2
  sfx(S.title2.from + 25, 'fs-878247.mp3', 0.24, '"Buy now." presses in'),
  // buy
  sfx(S.buy.from + 44, 'fs-687105.mp3', 2.0, 'click Buy now (quiet source, -10.7 dB peak: gain > 1)'),
  sfx(S.buy.from + 56, 'fs-878247.mp3', 0.22, 'available rolls 4 → 3'),
  // orders
  ...ORDER_LANDS.map((f, i) => sfx(S.orders.from + f, i % 2 ? 'fs-571581.mp3' : 'fs-84322.mp3', +((i % 2 ? 1.3 : 0.65) * (1 - i * 0.06)).toFixed(3), `order row ${i + 1} lands`)),
  sfx(S.orders.from + 66, 'fs-878247.mp3', 0.24, 'new order glows'),
  // outro: riser into the wordmark, impact on it, sparkle on the rule
  sfx(S.outro.from + 6, 'fs-877978.mp3', 0.32, 'cast flies in'),
  sfx(S.outro.from + 18, 'fs-855844.mp3', 0.22, 'more of the cast flies in'),
  sfx(S.outro.from + 44, 'fs-859482.mp3', 0.36, 'riser into the wordmark'),
  sfx(S.outro.from + 46, 'fs-812745.mp3', 0.38, 'wordmark presses in'),
  sfx(S.outro.from + 64, 'fs-878614.mp3', 0.26, 'rule grows'),
]

// BGM: tech-house (Mixkit, ~124 BPM). Its pre-drop gap ends at 14.25 s, which
// lands on the "Then suppliers go live." card (title1 at 14.2 s) when started at 0.
export const BGM = { src: 'audio/bgm-tech-house.mp3', volume: +(0.3 * MASTER).toFixed(3), fadeIn: 6, fadeOut: 40 }
