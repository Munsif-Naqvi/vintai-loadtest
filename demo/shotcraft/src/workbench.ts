// Workbench manifest (video-shotcraft references/workbench.md §2). Every table is
// imported from the same sources Main renders from: SHOTS, CAPTION_UNITS, SFX, BGM.
import { Main } from './Main'
import { CaptionBar, CAPTION_UNITS } from './Captions'
import { SHOT_COMPONENTS } from './shots'
import { TITLE_CARDS, TitleCardUnit } from './shots/TitleCard'
import { BGM, SFX } from './sound'
import { SHOTS, TOTAL, type ShotKey } from './timeline'
import { FPS, H, W } from './theme'

const LABELS: Record<ShotKey, string> = {
  open: 'S1 Brand open',
  hero: 'S2 Hero bale',
  deal: 'S3 Marketplace deal',
  title1: 'Title · go live',
  live: 'S4 Live room',
  grade: 'S5 AI grading',
  title2: 'Title · buy now',
  buy: 'S6 Buy now',
  orders: 'S7 Supplier orders',
  outro: 'S8 Outro',
}

const titleSchema = [
  { type: 'textarea', key: 'text', label: 'Title (*accent*, " / " = line break)', default: '' },
  { type: 'text', key: 'sub', label: 'Sub line', default: '' },
  { type: 'color', key: 'accent', label: 'Accent colour', default: '#D92D20' },
  { type: 'boolean', key: 'dot', label: 'Live dot', default: false },
]

export const WORKBENCH = {
  name: 'VintAI promo',
  fps: FPS,
  width: W,
  height: H,
  total: TOTAL,
  background: '#fff',
  shots: (Object.keys(SHOTS) as ShotKey[]).map((key) => {
    const base = { id: key, label: LABELS[key], from: SHOTS[key].from, duration: SHOTS[key].duration }
    if (key === 'title1' || key === 'title2') {
      return { ...base, component: TitleCardUnit, props: TITLE_CARDS[key], schema: titleSchema, cardId: 'title-card', cardName: 'Title card' }
    }
    return { ...base, component: SHOT_COMPONENTS[key]! }
  }),
  transitions: [],
  captions: CAPTION_UNITS.map((c) => ({
    id: `caption-${c.shot}`,
    label: `Caption · ${c.shot}`,
    from: c.at,
    duration: c.duration,
    component: CaptionBar,
    props: { text: c.text, duration: c.duration },
    schema: [{ type: 'textarea', key: 'text', label: 'Caption', default: '' }],
    durationProp: 'duration',
    cardId: 'caption',
    cardName: 'Caption bar',
  })),
  overlays: [],
  sfx: SFX.map((s) => ({ from: s.from, duration: s.durationInFrames ?? Math.min(150, TOTAL - s.from), src: s.src, volume: s.volume, label: s.note })),
  bgm: [{ from: 0, duration: TOTAL, src: BGM.src, volume: BGM.volume }],
  order: ['transitions', 'captions', 'overlays'],
  original: Main,
}
