// The supplier tutorial (mobile browser), beat by beat. Each beat shows one
// captured app state (capture.json, from scripts/capture-tutorial.mjs) with
// one caption. A beat can point at something (focus), zoom the phone to it,
// tap it, swap to the next captured state mid-beat, or drop an email
// notification from the top of the screen.

// fixed: in screen coordinates (a bar pinned to the bottom of the screen).
export type Box = { x: number; y: number; w: number; h: number; fixed?: boolean }
// A mark key on the beat's state, "state:key" for another state's mark, or a box.
export type MarkRef = string | Box

export type Beat = {
  state: string
  dur: number
  caption: string
  focus?: MarkRef | MarkRef[]
  tap?: MarkRef // tapped near the end of the beat (tapAt)
  tapAt?: number
  zoom?: number // camera zoom on the focus (1 = whole phone)
  scroll?: number // css px; default: centre the focus, or keep the scroll
  swap?: { state: string; at: number } // crossfade to another state mid-beat
  notify?: { kind: string; at: number; hold?: number } // a key of the guide's notes
}

export type Chapter = {
  key: string
  number: number
  title: string
  short: string
  points: string[]
  beats: Beat[]
}

const FIELD = (key: string, before: string, caption: string): Beat => ({
  state: before, dur: 84, caption, focus: `c1-new:${key}`, tap: `c1-new:${key}`, tapAt: 16, zoom: 1.45,
  swap: { state: `c1-new-${key}`, at: 30 },
})

export const CHAPTERS: Chapter[] = [
  {
    key: 'listings', number: 1, title: 'Your listings', short: 'Listings',
    points: ['Create a listing', 'Add photos and publish', 'Find and edit your bales'],
    beats: [
      { state: 'c1-dash', dur: 96, caption: 'This is your Dashboard. Everything else is in the menu.', focus: 'menu', tap: 'menu' },
      { state: 'c1-menu', dur: 66, caption: 'Tap Listings.', focus: 'listings', tap: 'listings', zoom: 1.2 },
      { state: 'c1-listings', dur: 96, caption: 'Listings shows every bale you’ve created, newest first.' },
      { state: 'c1-listings', dur: 90, caption: 'Filter them by Draft, Published or Out of Stock.', focus: 'tabs', zoom: 1.3 },
      { state: 'c1-listings', dur: 78, caption: 'To add a bale, tap New Listing.', focus: 'new', tap: 'new', zoom: 1.3 },
      { state: 'c1-new', dur: 96, caption: 'Fill in the details. Fields with a star are required.', scroll: 0 },
      FIELD('title', 'c1-new', 'Title: say what’s in the bale.'),
      FIELD('brand', 'c1-new-title', 'Brand: pick one, or Mixed brands for a mix.'),
      FIELD('category', 'c1-new-brand', 'Category: where buyers will find it.'),
      FIELD('pieces', 'c1-new-category', 'Pieces per bale: how many items are in one bale.'),
      FIELD('bales', 'c1-new-pieces', 'Available bales: how many bales you have to sell.'),
      FIELD('price', 'c1-new-bales', 'Price per bale, in pounds. Buyers pay this fixed price.'),
      FIELD('grade', 'c1-new-price', 'Declared grade: your honest grade. AI checks it on camera.'),
      FIELD('description', 'c1-new-grade', 'Description: era, condition, anything a buyer should know.'),
      { state: 'c1-new-description', dur: 120, caption: 'Save as Draft to finish later, or Publish to put it on sale.', focus: ['draft', 'publish'], tap: 'publish', zoom: 1.3 },
      { state: 'c1-published', dur: 110, caption: 'Published. Now add up to 3 photos. The first is the cover.', focus: 'photos' },
      { state: 'c1-photos', dur: 104, caption: 'Photos added. Set as cover changes which one buyers see first.', focus: 'photos' },
      { state: 'c1-photos', dur: 72, caption: 'Tap Done to go back to Listings.', focus: 'done', tap: 'done', zoom: 1.3 },
      { state: 'c1-listings2', dur: 96, caption: 'Your new bale is on the marketplace.', focus: 'row', zoom: 1.3 },
      { state: 'c1-listings2', dur: 72, caption: 'To change it later, tap Edit.', focus: 'edit', tap: 'edit', zoom: 1.4 },
      { state: 'c1-edit', dur: 104, caption: 'Change any detail, then tap Save Changes.', focus: 'save', zoom: 1.2 },
      { state: 'c1-edit', dur: 120, caption: 'Archive takes a bale off the marketplace. Photos are managed here too.', focus: ['lifecycle', 'photos'] },
    ],
  },
  {
    key: 'live', number: 2, title: 'Going live', short: 'Going live',
    points: ['Schedule a session or go live now', 'Broadcast and present your bales', 'Prove the grade with AI'],
    beats: [
      { state: 'c2-menu', dur: 84, caption: 'Open the menu and tap Live Sessions.', focus: 'live', tap: 'live', zoom: 1.2 },
      { state: 'c2-sessions', dur: 96, caption: 'Live Sessions: plan a show, or go live right now.' },
      { state: 'c2-sessions', dur: 78, caption: 'To plan ahead, tap Schedule Session.', focus: 'schedule', tap: 'schedule', zoom: 1.3 },
      { state: 'c2-schedule', dur: 84, caption: 'Give it a title and a start time.', focus: ['title', 'start'], zoom: 1.35, swap: { state: 'c2-schedule-filled', at: 34 } },
      { state: 'c2-schedule-filled', dur: 72, caption: 'Then tap Create Live Session.', focus: 'create', tap: 'create', zoom: 1.35 },
      { state: 'c2-scheduled', dur: 90, caption: 'Saved. It waits under Scheduled until it’s time.', focus: 'c2-sessions:tabs', zoom: 1.3 },
      { state: 'c2-golive-typed', dur: 104, caption: 'Ready right now? Type a title and tap Go Live Now.', focus: 'field', tap: 'golive', zoom: 1.35 },
      { state: 'c2-sessions-live', dur: 90, caption: 'Your session is live. Tap Present to open your studio.', focus: 'open', tap: 'open', zoom: 1.35 },
      { state: 'c2-present', dur: 96, caption: 'Start broadcasting within 3 minutes, or the session closes.', focus: { x: 16, y: 184, w: 358, h: 50 }, zoom: 1.3, scroll: 0 },
      { state: 'c2-present', dur: 84, caption: 'Tap Enable Camera, and allow camera access.', focus: 'enable', tap: 'enable', scroll: 0 },
      { state: 'c2-camera', dur: 100, caption: 'Pick a camera, and mute or unmute your mic.', focus: { x: 26, y: 668, w: 190, h: 48 }, zoom: 1.35, scroll: 140 },
      { state: 'c2-camera', dur: 78, caption: 'When you’re ready, tap Start Broadcasting.', focus: 'start', tap: 'start', zoom: 1.35, scroll: 140 },
      { state: 'c2-live', dur: 100, caption: 'You’re on air. Resellers are watching.', focus: ['badge', 'watching'], zoom: 1.2, scroll: 120 },
      { state: 'c2-live', dur: 110, caption: 'Optional: add bales to Upcoming, so viewers know what’s next.', focus: 'upcoming', tap: 'add' },
      { state: 'c2-upcoming', dur: 100, caption: 'To show a bale on camera, tap Present next to it.', focus: 'switch', tap: 'present' },
      { state: 'c2-presenting', dur: 100, caption: 'Viewers now see this bale, its price and Buy now.', focus: 'current', zoom: 1.25 },
      { state: 'c2-presenting', dur: 90, caption: 'Now prove the grade. Tap Start AI grading.', focus: 'gradePanel', tap: 'grade', zoom: 1.25 },
      { state: 'c2-shot1', dur: 100, caption: 'Show the full front of the garment, then tap Capture.', focus: 'panel', tap: 'capture', scroll: 300 },
      { state: 'c2-shot2', dur: 88, caption: 'Next, a close-up of the surface and details.', focus: 'panel', tap: 'capture', scroll: 300 },
      { state: 'c2-shot3', dur: 80, caption: 'Then the full back.', focus: 'panel', tap: 'capture', scroll: 300 },
      { state: 'c2-analysis', dur: 80, caption: 'All three shots done. Tap Start Analysis.', focus: 'panel', tap: 'analyse' },
      { state: 'c2-analyzing', dur: 66, caption: 'VintAI checks the item against your declared grade.' },
      { state: 'c2-result', dur: 130, caption: 'A match: your grade is confirmed, and viewers see it live.', focus: ['grade', 'visible'], zoom: 1.25 },
      {
        state: 'c2-result', dur: 170, caption: 'A reseller just bought the bale. You get an email with the receipt and every order detail.',
        notify: { kind: 'placed', at: 10, hold: 130 },
      },
      { state: 'c2-result', dur: 84, caption: 'Show over? Tap the red ✕ to end the session.', focus: 'c2-live:end', tap: 'c2-live:end', zoom: 1.25, scroll: 0 },
      { state: 'c2-ended', dur: 84, caption: 'Session ended. You’ll find it under Ended.' },
    ],
  },
  {
    key: 'orders', number: 3, title: 'Orders & settings', short: 'Orders',
    points: ['Check your dashboard', 'Ship an order', 'Manage your account'],
    beats: [
      { state: 'c3-dash', dur: 96, caption: 'On your Dashboard, orders waiting to ship are up top.', focus: 'ship', zoom: 1.2 },
      { state: 'c3-dash', dur: 104, caption: 'Your numbers: listings, sales, stock and orders to ship.', focus: 'stats', zoom: 1.2 },
      { state: 'c3-dash', dur: 90, caption: 'Upcoming sessions and recent orders are here too.', focus: ['upcoming', 'recent'], scroll: 690 },
      { state: 'c3-dash', dur: 54, caption: 'Open the menu and tap Orders.', focus: 'menu', tap: 'menu', tapAt: 38, scroll: 0 },
      { state: 'c3-menu', dur: 60, caption: 'Open the menu and tap Orders.', focus: 'orders', tap: 'orders', zoom: 1.2 },
      { state: 'c3-orders', dur: 84, caption: 'Every order across your listings, newest first.' },
      { state: 'c3-orders', dur: 78, caption: 'Tap Awaiting shipment to see what needs sending.', focus: 'awaiting', tap: 'awaiting', zoom: 1.35 },
      { state: 'c3-awaiting', dur: 72, caption: 'Tap an order to open it.', focus: 'order', tap: 'link', zoom: 1.25 },
      { state: 'c3-order', dur: 100, caption: 'The order: buyer, date, price and total.', focus: { x: 16, y: 140, w: 358, h: 400 } },
      { state: 'c3-order', dur: 100, caption: 'Order status shows where it is: Paid, Shipped, Completed.', focus: 'status', zoom: 1.15 },
      { state: 'c3-order', dur: 96, caption: 'Ship to: the buyer’s name, phone and address.', focus: 'shipto', zoom: 1.15 },
      { state: 'c3-order', dur: 90, caption: 'Packed and sent? Tap Mark as Shipped.', focus: 'shipping', tap: 'ship', zoom: 1.15 },
      { state: 'c3-confirm', dur: 78, caption: 'Check the details, then tap Confirm.', focus: 'confirm', tap: 'confirm', zoom: 1.3 },
      {
        state: 'c3-shipped', dur: 150, caption: 'Shipped. The buyer is emailed, and so are you.', focus: 'status', zoom: 1.15,
        notify: { kind: 'shipped', at: 24, hold: 110 },
      },
      { state: 'c3-shipped', dur: 120, caption: 'Every stage sends an email, to you and the buyer: placed, shipped and completed.', focus: 'status', zoom: 1.15 },
      { state: 'c3-shipped', dur: 78, caption: 'Your account is under your initials.', focus: 'account', tap: 'account', zoom: 1.3, scroll: 0 },
      { state: 'c3-account', dur: 60, caption: 'Tap Account.', focus: 'settings', tap: 'settings', zoom: 1.3 },
      { state: 'c3-settings', dur: 90, caption: 'Change your display name here…', focus: { x: 16, y: 140, w: 358, h: 150 }, zoom: 1.25 },
      { state: 'c3-settings', dur: 84, caption: '…upload an avatar…', focus: { x: 16, y: 334, w: 358, h: 140 }, zoom: 1.25 },
      { state: 'c3-settings', dur: 96, caption: '…and change your password.', focus: { x: 16, y: 515, w: 358, h: 240 }, zoom: 1.15 },
    ],
  },
]

export const INTRO_DUR = 250
export const CARD_DUR = 120
export const OUTRO_DUR = 200

export type Segment =
  | { kind: 'intro'; start: number; dur: number }
  | { kind: 'card'; start: number; dur: number; chapter: number }
  | { kind: 'beat'; start: number; dur: number; chapter: number; index: number; beat: Beat; prev: Beat | null }
  | { kind: 'outro'; start: number; dur: number }

// The full film; chapter = only that chapter (card + beats), for the per-chapter cuts.
export const buildSegments = (chapters: Chapter[], only?: number): Segment[] => {
  const out: Segment[] = []
  let t = 0
  if (only === undefined) { out.push({ kind: 'intro', start: t, dur: INTRO_DUR }); t += INTRO_DUR }
  chapters.forEach((ch, ci) => {
    if (only !== undefined && only !== ci) return
    out.push({ kind: 'card', start: t, dur: CARD_DUR, chapter: ci }); t += CARD_DUR
    ch.beats.forEach((beat, i) => {
      out.push({ kind: 'beat', start: t, dur: beat.dur, chapter: ci, index: i, beat, prev: i > 0 ? ch.beats[i - 1] : null })
      t += beat.dur
    })
  })
  out.push({ kind: 'outro', start: t, dur: OUTRO_DUR }); t += OUTRO_DUR
  return out
}

export const totalOf = (segs: Segment[]) => segs.reduce((a, s) => a + s.dur, 0)
