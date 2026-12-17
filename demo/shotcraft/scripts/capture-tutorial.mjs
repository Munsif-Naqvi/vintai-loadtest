// Captures the supplier tutorial (mobile browser) from the real app at phone
// width: every step is a real page state, saved as page tiles plus the boxes
// of what gets tapped (src/tutorial/capture.json).
//
//   cd demo && node shotcraft/stage/tutorial-state.mjs
//   cd shotcraft && node scripts/capture-tutorial.mjs
//
// Needs the app on localhost:3000 against the local demo database, and the
// live-rooms Worker for the viewer count. No real camera: the supplier's
// camera is a canvas showing jacket photos (scripts/fake-media.js). Locally
// there is no Cloudflare, so three server answers are stood in for: the live
// session is inserted directly (Go Live Now), the broadcast connection is
// faked, and the AI grade is the result shown in the promo.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serviceClient } from '../../lib/env.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const OUT = path.join(ROOT, 'public/tut')
const META = path.join(ROOT, 'src/tutorial/capture.json')
const STAGE = JSON.parse(fs.readFileSync(path.join(ROOT, 'stage/tutorial-state.json'), 'utf8'))
const BASE = 'http://localhost:3000'
const PASSWORD = 'Demo-Only-Password-1!'
const VW = 390
const VH = 740
const DSF = 3
const TILE = 1300
const db = serviceClient()

const LISTING = {
  title: 'Leather bombers & flight jackets, 80s–90s',
  brand: 'Mixed brands',
  category: 'Jackets & Coats',
  pieces: '15',
  bales: '3',
  price: '690',
  grade: 'B',
  description: '15 leather bombers and flight jackets. Soft hides, working zips, honest creasing at the elbows.',
}
const SESSION_TITLE = 'Leather & workwear drop'

// ONLY_CH3=1 re-captures chapter 3 and keeps the rest.
const ONLY_CH3 = !!process.env.ONLY_CH3
if (!ONLY_CH3) fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(path.dirname(META), { recursive: true })

const CLEAN_CSS = `
  ::-webkit-scrollbar{display:none!important}
  html{scrollbar-width:none!important}
  nextjs-portal{display:none!important}
  *{caret-color:transparent!important}
  *,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important;animation-duration:0s!important;animation-delay:0s!important}`

const photo = (n) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, `stage/photos/tut-${n}.jpg`)).toString('base64')
const FAKE_MEDIA = fs.readFileSync(path.join(HERE, 'fake-media.js'), 'utf8')
  .replace('__CAMS__', JSON.stringify({ front: photo('front'), closeup: photo('closeup'), back: photo('back') }))

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const meta = ONLY_CH3 ? JSON.parse(fs.readFileSync(META, 'utf8')) : { viewport: { w: VW, h: VH }, dsf: DSF, states: {} }

async function signedIn(email, { media = false, dsf = DSF } = {}) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: dsf, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London' })
  await ctx.addInitScript((css) => {
    const add = () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s) }
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add)
  }, CLEAN_CSS)
  if (media) await ctx.addInitScript(FAKE_MEDIA)
  const page = await ctx.newPage()
  await page.goto(`${BASE}/sign-in`)
  await page.fill('#email', email)
  await page.fill('#password', PASSWORD)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'), { timeout: 90000 })
  return page
}

const page = await signedIn('northern@demo.vintai.invalid', { media: true })

// Stand-ins for the Cloudflare-backed answers (see the header comment).
let fake = null
await page.route('**/*', async (route) => {
  const req = route.request()
  if (req.url().endsWith('/__whip')) {
    return route.fulfill({ status: 201, headers: { Location: '/__whip/1', 'content-type': 'application/sdp' }, body: 'v=0\r\n' })
  }
  if (fake && req.method() === 'POST' && req.headers()['next-action']) {
    const res = await route.fetch()
    let body = await res.text()
    if (fake.match.test(body)) {
      const f = fake
      fake = null
      body = body.replace(/^1:\{.*$/m, '1:' + JSON.stringify(f.value))
      if (f.delay) await new Promise((r) => setTimeout(r, f.delay))
    }
    return route.fulfill({ response: res, body })
  }
  return route.continue()
})

async function settle(ms = 500) {
  await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(ms)
}

async function go(url) {
  await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 120000 })
  await settle(600)
}

// Saves the page as it is now. Full pages are tiles of TILE css px; `view`
// saves only what is on screen (menus, dialogs) at the current scroll.
async function snap(name, { view = false } = {}) {
  await page.evaluate(() => document.activeElement?.blur?.())
  const info = await page.evaluate(() => ({
    h: document.documentElement.scrollHeight,
    sy: Math.round(scrollY),
    header: Math.round(document.querySelector('header')?.getBoundingClientRect().height ?? 0),
    url: location.pathname,
  }))
  const state = { url: info.url, header: info.header, marks: {} }
  if (view) {
    const file = `${name}.jpg`
    await page.screenshot({ path: `${OUT}/${file}`, type: 'jpeg', quality: 92 })
    Object.assign(state, { view: true, scrollY: info.sy, h: VH, tiles: [{ file, y: 0, h: VH }] })
  } else {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(150)
    const h = await page.evaluate(() => document.documentElement.scrollHeight)
    const tiles = []
    for (let y = 0, i = 0; y < h; y += TILE, i++) {
      const th = Math.min(TILE, h - y)
      const file = `${name}-${i}.jpg`
      await page.screenshot({ path: `${OUT}/${file}`, type: 'jpeg', quality: 92, fullPage: true, clip: { x: 0, y, width: VW, height: th } })
      tiles.push({ file, y, h: th })
    }
    Object.assign(state, { h, tiles })
    await page.evaluate((y) => window.scrollTo(0, y), info.sy)
  }
  meta.states[name] = state
  console.log(`  ${name}${view ? ' (view)' : ''} ${state.h}px`)
  return name
}

// Box of an element in page coordinates, stored on a state.
async function mark(name, key, locator) {
  await locator.waitFor({ state: 'visible', timeout: 30000 })
  meta.states[name].marks[key] = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.x), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }
  })
}

async function scrollTo(locator, offset = 160) {
  await locator.evaluate((el, off) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - off), offset)
  await page.waitForTimeout(200)
}

const menuButton = () => page.getByRole('button', { name: 'Open navigation menu' })
const mobileNav = () => page.locator('nav[aria-label="Main"]').last()
const save = () => fs.writeFileSync(META, JSON.stringify(meta, null, 1))

// ---------------------------------------------------------------- Ch1 Listings
if (!ONLY_CH3) {
console.log('Ch1 listings')
await go('/supplier')
await snap('c1-dash')
await mark('c1-dash', 'menu', menuButton())

await menuButton().click()
await settle(300)
await snap('c1-menu', { view: true })
await mark('c1-menu', 'listings', mobileNav().getByRole('link', { name: 'Listings', exact: true }))
await mobileNav().getByRole('link', { name: 'Listings', exact: true }).click()
await page.waitForURL('**/supplier/listings')
await settle(600)
await snap('c1-listings')
await mark('c1-listings', 'new', page.getByRole('link', { name: /new listing/i }))
await mark('c1-listings', 'tabs', page.getByRole('link', { name: 'Draft', exact: true }).locator('xpath=..'))

await page.getByRole('link', { name: /new listing/i }).click()
await page.waitForURL('**/supplier/listings/new')
await settle(600)
const FIELDS = [
  ['title', page.locator('#title'), (l) => l.fill(LISTING.title)],
  ['brand', page.getByLabel('Brand'), (l) => l.selectOption({ label: LISTING.brand })],
  ['category', page.locator('#category'), (l) => l.selectOption({ label: LISTING.category })],
  ['pieces', page.locator('#pieces_per_bale'), (l) => l.fill(LISTING.pieces)],
  ['bales', page.locator('#available_quantity'), (l) => l.fill(LISTING.bales)],
  ['price', page.locator('#price'), (l) => l.fill(LISTING.price)],
  ['grade', page.locator('#declared_grade'), (l) => l.selectOption({ value: LISTING.grade })],
  ['description', page.locator('#description'), (l) => l.fill(LISTING.description)],
]
await snap('c1-new')
for (const [key, loc] of FIELDS) await mark('c1-new', key, loc.locator('xpath=ancestor::*[label][1]'))
await mark('c1-new', 'draft', page.getByRole('button', { name: /save as draft/i }))
await mark('c1-new', 'publish', page.getByRole('button', { name: /^publish$/i }))
for (const [key, loc, fill] of FIELDS) {
  await fill(loc)
  await snap(`c1-new-${key}`)
}
await mark('c1-new-description', 'draft', page.getByRole('button', { name: /save as draft/i }))
await mark('c1-new-description', 'publish', page.getByRole('button', { name: /^publish$/i }))

await page.getByRole('button', { name: /^publish$/i }).click()
await page.getByText('Listing published.').waitFor({ timeout: 60000 })
await settle(600)
await snap('c1-published')
await mark('c1-published', 'status', page.getByText('Listing published.'))
await mark('c1-published', 'photos', page.getByRole('heading', { name: 'Photos' }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
const fileInput = page.locator('input[type=file]').first()
await fileInput.setInputFiles(path.join(ROOT, 'stage/photos/tut-front.jpg'))
await page.waitForFunction(() => document.querySelectorAll('main img').length >= 1, null, { timeout: 60000 })
await settle(1500)
await fileInput.setInputFiles(path.join(ROOT, 'stage/photos/tut-closeup.jpg'))
await page.waitForFunction(() => document.querySelectorAll('main img').length >= 2, null, { timeout: 60000 })
await settle(1500)
await snap('c1-photos')
await mark('c1-photos', 'photos', page.getByRole('heading', { name: 'Photos' }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('c1-photos', 'done', page.getByRole('button', { name: /done, go to listings/i }))
save()

await page.getByRole('button', { name: /done, go to listings/i }).click()
await page.waitForURL('**/supplier/listings')
await settle(800)
await snap('c1-listings2')
const newEdit = page.locator('main a[href$="/edit"]').first()
const newRow = newEdit.locator('xpath=ancestor::*[.//img][1]')
await mark('c1-listings2', 'row', newRow)
await mark('c1-listings2', 'edit', newEdit)
await mark('c1-listings2', 'search', page.getByPlaceholder(/search by title/i))

await newEdit.click()
await page.waitForURL('**/edit')
await settle(800)
await snap('c1-edit')
await mark('c1-edit', 'title', page.locator('#title').locator('xpath=ancestor::*[label][1]'))
await mark('c1-edit', 'save', page.getByRole('button', { name: /save changes/i }))
await mark('c1-edit', 'lifecycle', page.getByText('Listing lifecycle').locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('c1-edit', 'photos', page.getByText('Images', { exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
const listingId = page.url().split('/').at(-2)
save()

// ---------------------------------------------------------------- Ch2 Going live
console.log('Ch2 going live')
await scrollTo(page.locator('body'), 0)
await menuButton().click()
await settle(300)
await snap('c2-menu', { view: true })
await mark('c2-menu', 'live', mobileNav().getByRole('link', { name: 'Live Sessions' }))
await mobileNav().getByRole('link', { name: 'Live Sessions' }).click()
await page.waitForURL('**/supplier/live-sessions')
await settle(800)
await snap('c2-sessions')
await mark('c2-sessions', 'schedule', page.getByRole('link', { name: /schedule session/i }))
await mark('c2-sessions', 'golive', page.locator('#go-live-title').locator('xpath=ancestor::form[1]'))
await mark('c2-sessions', 'tabs', page.getByText(/^Scheduled/).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))

await page.getByRole('link', { name: /schedule session/i }).click()
await page.waitForURL('**/live-sessions/new')
await settle(600)
await snap('c2-schedule')
await mark('c2-schedule', 'title', page.locator('#title').locator('xpath=ancestor::*[label][1]'))
await mark('c2-schedule', 'start', page.locator('#scheduled_start_at').locator('xpath=ancestor::*[label][1]'))
await page.locator('#title').fill('Sunday denim & workwear')
await page.locator('#scheduled_start_at').fill('2026-12-20T18:00')
await snap('c2-schedule-filled')
await mark('c2-schedule-filled', 'create', page.getByRole('button', { name: /create live session/i }))
await page.getByRole('button', { name: /create live session/i }).click()
await page.waitForURL((u) => !u.pathname.endsWith('/new'), { timeout: 60000 })
await settle(1000)
await snap('c2-scheduled')
console.log('   after schedule:', page.url())

await go('/supplier/live-sessions')
await page.locator('#go-live-title').fill(SESSION_TITLE)
await snap('c2-golive-typed')
await mark('c2-golive-typed', 'golive', page.getByRole('button', { name: /go live now/i }))
await mark('c2-golive-typed', 'field', page.locator('#go-live-title').locator('xpath=ancestor::form[1]'))

// Go Live Now creates a Cloudflare input; locally the session is inserted.
const now = new Date().toISOString()
const { data: session, error: sessionError } = await db.from('live_sessions').insert({
  supplier_id: STAGE.supplierId, title: SESSION_TITLE, status: 'Live', scheduled_start_at: now, started_at: now,
  scheduled_time_zone: 'Europe/London', cloudflare_stream_id: 'demo-tutorial', webrtc_playback_url: 'https://stream.invalid/webrtc/play',
}).select('id').single()
if (sessionError) throw sessionError
await go('/supplier/live-sessions')
await snap('c2-sessions-live')
const presentLink = page.locator(`a[href*="${session.id}"]`).first()
await mark('c2-sessions-live', 'open', presentLink)
save()

// A few resellers watching, for the viewer count.
const watchers = []
for (const who of ['rewind', 'attic', 'thread', 'loop']) {
  const email = who === 'rewind' ? 'buyer@demo.vintai.invalid' : `${who}@demo.vintai.invalid`
  const w = await signedIn(email, { dsf: 1 })
  await w.goto(`${BASE}/live/${session.id}/watch`, { waitUntil: 'domcontentloaded' })
  watchers.push(w)
}

await presentLink.click()
await page.waitForURL('**/present')
await settle(2000)
await snap('c2-present')
await mark('c2-present', 'enable', page.getByRole('button', { name: /enable camera/i }))
await mark('c2-present', 'notice', page.getByText(/Waiting for broadcast to start/).locator('xpath=..'))

await page.getByRole('button', { name: /enable camera/i }).click()
await page.getByRole('button', { name: /start broadcasting/i }).waitFor()
await settle(1500)
await snap('c2-camera')
await mark('c2-camera', 'start', page.getByRole('button', { name: /start broadcasting/i }))
await mark('c2-camera', 'camera', page.locator('select').filter({ has: page.locator('option', { hasText: 'Back camera' }) }))
await mark('c2-camera', 'mic', page.getByRole('button', { name: /mute microphone/i }))

fake = { match: /Broadcast connection details/, value: { success: true, webRtcPublishUrl: `${BASE}/__whip` } }
await page.getByRole('button', { name: /start broadcasting/i }).click()
await page.getByText('Broadcasting', { exact: true }).waitFor({ timeout: 30000 })
await settle(2500)
await snap('c2-live')
await mark('c2-live', 'badge', page.getByText('Broadcasting', { exact: true }))
await mark('c2-live', 'watching', page.getByText(/\d+ watching/))
await mark('c2-live', 'status', page.getByText(/You’re broadcasting/))
await mark('c2-live', 'end', page.locator('form').filter({ has: page.locator('button svg') }).first().getByRole('button'))

// Upcoming listings, then present the new bale.
const upcoming = page.getByText('Upcoming Listings (optional)').locator('xpath=ancestor::*[contains(@class,"rounded")][1]')
const upRow = upcoming.locator('li, div').filter({ hasText: LISTING.title }).filter({ has: page.getByRole('button', { name: 'Add' }) }).last()
await mark('c2-live', 'upcoming', upcoming)
await mark('c2-live', 'add', upRow.getByRole('button', { name: 'Add' }))
await upRow.getByRole('button', { name: 'Add' }).click()
await settle(1500)
await snap('c2-upcoming')
await mark('c2-upcoming', 'upcoming', upcoming)
const switchPanel = page.getByText('Switch presentation').locator('xpath=ancestor::*[contains(@class,"rounded")][1]')
const presentRow = switchPanel.locator('li, div').filter({ hasText: LISTING.title }).filter({ has: page.getByRole('button', { name: 'Present' }) }).last()
await mark('c2-upcoming', 'switch', switchPanel)
await mark('c2-upcoming', 'present', presentRow.getByRole('button', { name: 'Present' }))
await presentRow.getByRole('button', { name: 'Present' }).click()
await page.getByRole('button', { name: /start ai grading/i }).waitFor({ timeout: 30000 })
await settle(1500)
await snap('c2-presenting')
await mark('c2-presenting', 'current', page.getByText('Currently presenting', { exact: false }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('c2-presenting', 'grade', page.getByRole('button', { name: /start ai grading/i }))
await mark('c2-presenting', 'gradePanel', page.getByRole('button', { name: /start ai grading/i }).locator('xpath=ancestor::*[contains(@class,"rounded-xl")][1]'))
save()

await page.getByRole('button', { name: /start ai grading/i }).click()
await page.getByText(/Shot 1 of 3/).waitFor({ timeout: 30000 })
await settle(800)
for (const [i, next] of [[1, 'closeup'], [2, 'back'], [3, null]]) {
  const name = `c2-shot${i}`
  await snap(name)
  await mark(name, 'capture', page.getByRole('button', { name: /^capture$/i }))
  await mark(name, 'panel', page.getByRole('button', { name: /^capture$/i }).locator('xpath=ancestor::*[contains(@class,"rounded-xl")][1]'))
  await page.getByRole('button', { name: /^capture$/i }).click()
  if (next) {
    await page.getByText(new RegExp(`Shot ${i + 1} of 3`)).waitFor({ timeout: 60000 })
    await page.evaluate((n) => window.__setCam(n), next)
    await settle(1000)
  }
}
await page.getByRole('button', { name: /start analysis/i }).waitFor({ timeout: 30000 })
await settle(800)
await snap('c2-analysis')
await mark('c2-analysis', 'analyse', page.getByRole('button', { name: /start analysis/i }))
await mark('c2-analysis', 'panel', page.getByRole('button', { name: /start analysis/i }).locator('xpath=ancestor::*[contains(@class,"rounded-xl")][1]'))

const DEFECTS = [
  { type: 'scuff', location: 'Cuffs', description: 'Light scuffing on both cuffs', severity: 'minor' },
  { type: 'crease', location: 'Elbows', description: 'Natural creasing at the elbows', severity: 'minor' },
]
const GRADE = {
  status: 'Completed', observed_grade: 'B', assessment_status: 'assessable', confidence: 0.92,
  assessment: 'Supple hide with even patina. Creasing at the elbows and light scuffs on the cuffs; lining intact.',
  defects_found: DEFECTS, uncertainty_reason: null, verification_result: 'Match',
  verification_reason: 'Wear is consistent with the declared Grade B.', failure_reason: null,
}
fake = { match: /"imageNumber":3/, value: { success: true, imageNumber: 3, complete: true, grading: GRADE }, delay: 4000 }
await page.getByRole('button', { name: /start analysis/i }).click()
await page.getByRole('button', { name: /analyzing item/i }).waitFor({ timeout: 10000 })
await snap('c2-analyzing', { view: true })
await page.getByText('Observed: Grade B').waitFor({ timeout: 60000 })
await settle(800)
// Keep the database in step with what the screen shows.
await db.from('grading_jobs').update({ ...GRADE, model: 'demo', prompt_version: 'demo', completed_at: new Date().toISOString() })
  .eq('status', 'Pending').in('presentation_id', (await db.from('presentations').select('id').eq('live_session_id', session.id)).data.map((p) => p.id))
await snap('c2-result')
const resultPanel = page.getByText('Observed: Grade B').locator('xpath=ancestor::*[contains(@class,"rounded-xl")][1]')
await mark('c2-result', 'panel', resultPanel)
await mark('c2-result', 'grade', page.getByText('Observed: Grade B').locator('xpath=ancestor::div[2]'))
await mark('c2-result', 'visible', page.getByText(/now visible live to your viewers/))
save()

// A reseller buys the bale while it's on air: the order the notification is for.
const { data: listingRow } = await db.from('listings').select('id, title, price, available_quantity').eq('id', listingId).single()
const rewind = STAGE.buyers.rewind
const { error: orderError } = await db.from('orders').insert({
  listing_id: listingRow.id, buyer_id: rewind.id, quantity: 1, unit_price: listingRow.price, total_price: listingRow.price,
  listing_title: listingRow.title, status: 'Paid', stripe_payment_intent_id: 'pi_tut_live', inventory_claimed_at: new Date().toISOString(),
  recipient_name: rewind.recipient_name, phone: '+44 7700 900300', address: rewind.address, city: rewind.city,
  postal_code: rewind.postal_code, country: 'GB', address_recognized: true,
})
if (orderError) throw orderError
await db.from('listings').update({ available_quantity: listingRow.available_quantity - 1 }).eq('id', listingRow.id)

const endButton = page.locator('form').filter({ has: page.locator('button svg') }).first().getByRole('button')
await scrollTo(page.locator('body'), 0)
await endButton.click()
await page.waitForFunction(() => !document.body.innerText.includes('Broadcasting\n'), null, { timeout: 60000 }).catch(() => {})
await settle(3000)
await snap('c2-ended')
for (const w of watchers) await w.context().close()
save()

} // chapters 1-2

// ---------------------------------------------------------------- Ch3 Orders & settings
console.log('Ch3 orders')
await go('/supplier')
await snap('c3-dash')
await mark('c3-dash', 'ship', page.getByText('Awaiting shipment').first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('c3-dash', 'stats', page.getByText('Published Listings').locator('xpath=ancestor::*[contains(@class,"grid")][1]'))
await mark('c3-dash', 'upcoming', page.getByRole('heading', { name: 'Upcoming Sessions' }))
await mark('c3-dash', 'recent', page.getByRole('heading', { name: 'Recent Orders' }))
await mark('c3-dash', 'menu', menuButton())

await menuButton().click()
await settle(300)
await snap('c3-menu', { view: true })
await mark('c3-menu', 'orders', mobileNav().getByRole('link', { name: 'Orders', exact: true }))
await mobileNav().getByRole('link', { name: 'Orders', exact: true }).click()
await page.waitForURL('**/supplier/orders')
await settle(800)
await snap('c3-orders')
const awaiting = page.locator('main').getByText(/^Awaiting shipment/).first()
await mark('c3-orders', 'awaiting', awaiting)
await awaiting.click()
await page.waitForURL(/status=|awaiting|filter/i, { timeout: 30000 }).catch(() => {})
await settle(1000)
await snap('c3-awaiting')
const firstOrder = page.locator('main a[href*="/supplier/orders/"]').first()
await mark('c3-awaiting', 'order', firstOrder.locator('xpath=ancestor::*[contains(@class,"border-b") or self::li][1]'))
await mark('c3-awaiting', 'link', firstOrder)
await firstOrder.click()
await page.waitForURL(/\/supplier\/orders\/[^/]+$/)
await settle(1000)
await snap('c3-order')
const shipButton = page.getByRole('button', { name: /mark as shipped/i })
await mark('c3-order', 'ship', shipButton)
for (const [key, text] of [['status', 'Order status'], ['shipto', 'Ship to'], ['shipping', 'Shipping action']]) {
  const t = page.getByText(text, { exact: true }).first()
  if (await t.count()) await mark('c3-order', key, t.locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
}
await scrollTo(shipButton, 420)
await shipButton.click()
await page.getByRole('alertdialog').waitFor()
await settle(400)
await snap('c3-confirm', { view: true })
await mark('c3-confirm', 'confirm', page.getByRole('button', { name: 'Confirm' }))
await page.getByRole('button', { name: 'Confirm' }).click()
await page.getByRole('alertdialog').waitFor({ state: 'detached' })
await settle(1500)
await snap('c3-shipped')
const shipped = page.getByText('Shipped', { exact: true })
if (await shipped.count()) await mark('c3-shipped', 'shipped', shipped.last())
for (const [key, text] of [['status', 'Order status'], ['shipping', 'Shipping action']]) {
  const t = page.getByText(text, { exact: true }).first()
  if (await t.count()) await mark('c3-shipped', key, t.locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
}
save()

await scrollTo(page.locator('body'), 0)
const account = page.getByRole('button', { name: /account menu/i })
await mark('c3-shipped', 'account', account)
await account.click()
await settle(300)
await snap('c3-account', { view: true })
await mark('c3-account', 'settings', page.getByRole('menuitem', { name: 'Account' }))
await page.getByRole('menuitem', { name: 'Account' }).click()
await page.waitForURL('**/settings')
await settle(1000)
await snap('c3-settings')
for (const [key, text] of [['account', 'Account'], ['name', 'Display name'], ['avatar', 'Avatar'], ['upload', 'Upload avatar'], ['password', 'Change Password'], ['current', 'Current password']]) {
  const t = page.locator('main').getByText(text, { exact: true }).first()
  if (await t.count()) await mark('c3-settings', key, t)
}
save()
await browser.close()
console.log('Wrote', path.relative(ROOT, META))
