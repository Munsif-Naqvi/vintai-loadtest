// The one timeline (SPEC.md §4). Captions, SFX and transitions derive from it.
export type ShotKey = 'open' | 'hero' | 'deal' | 'title1' | 'live' | 'grade' | 'title2' | 'buy' | 'orders' | 'outro'

const ORDER: [ShotKey, number][] = [
  ['open', 104], // brand-ink-open: wordmark + 1 s hold
  ['hero', 172], // spotlight-hero-card: one bale
  ['deal', 150], // deck-deal-flyin: the marketplace
  ['title1', 52], // paper-title-card
  ['live', 120], // PageCam: the live room
  ['grade', 150], // scanline-annotate-focus: AI grade
  ['title2', 52], // paper-title-card
  ['buy', 100], // PageCam + click + DigitRoll
  ['orders', 90], // row-embed
  ['outro', 160], // outro-group-photo-launch + sign-off hold
]

export const SHOTS = {} as Record<ShotKey, { from: number; duration: number }>
let at = 0
for (const [key, duration] of ORDER) {
  SHOTS[key] = { from: at, duration }
  at += duration
}
export const TOTAL = at

// Bottom narration, relative to its shot (C1: no silent product shots).
export const CAPTIONS: { shot: ShotKey; from: number; duration: number; text: string }[] = [
  { shot: 'live', from: 18, duration: 100, text: 'Suppliers present each bale on camera.' },
  { shot: 'grade', from: 10, duration: 136, text: 'VintAI checks the grade live, against what the supplier declared.' },
  { shot: 'buy', from: 8, duration: 90, text: 'Fixed price. No bidding. One tap.' },
  { shot: 'orders', from: 6, duration: 82, text: 'Orders land with the supplier, ready to ship.' },
]
