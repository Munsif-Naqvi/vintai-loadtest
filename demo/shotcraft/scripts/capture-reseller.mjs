// Captures the reseller tutorial (mobile browser) from the real app at phone
// width, signed in as Rewind Vintage Store: every step is a real page state,
// saved as page tiles plus the boxes of what gets tapped
// (src/tutorial/capture-reseller.json).
//
//   cd demo && node shotcraft/stage/reseller-state.mjs
//   cd shotcraft && node scripts/capture-reseller.mjs
//
// Needs the app on localhost:3000 against the local demo database, and the
// live-rooms Worker for the viewer count and the AI grade. No real camera:
// the live video is a jacket photo laid over the player. Locally there is no
// Stripe, so the payment step is skipped: the filled shipping form is real,
// then the order is recorded as Paid and the real "Order confirmed" page is
// captured. The supplier marking the order shipped is a database update.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serviceClient } from '../../lib/env.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const OUT = path.join(ROOT, 'public/tut-res')
const META = path.join(ROOT, 'src/tutorial/capture-reseller.json')
const STAGE = JSON.parse(fs.readFileSync(path.join(ROOT, 'stage/reseller-state.json'), 'utf8'))
const BASE = 'http://localhost:3000'
const PASSWORD = 'Demo-Only-Password-1!'
const VW = 390
const VH = 740
const DSF = 3
const TILE = 1300
const db = serviceClient()

const SHIP = { name: 'Sam Patel', country: 'United Kingdom', phone: '7911 123456', line1: '14 Brick Lane', city: 'London', postcode: 'E1 6RF' }
const LEATHER = 'Leather bombers & flight jackets, 80s–90s'

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })

const CLEAN_CSS = `
  ::-webkit-scrollbar{display:none!important}
  html{scrollbar-width:none!important}
  nextjs-portal{display:none!important}
  *{caret-color:transparent!important}
  *,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important;animation-duration:0s!important;animation-delay:0s!important}`
const CAMERA = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, 'stage/photos/tut-front.jpg')).toString('base64')

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const meta = { viewport: { w: VW, h: VH }, dsf: DSF, states: {} }

async function signedIn(email, { dsf = DSF } = {}) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: dsf, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London' })
  await ctx.addInitScript((css) => {
    const add = () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s) }
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add)
  }, CLEAN_CSS)
  const page = await ctx.newPage()
  await page.goto(`${BASE}/sign-in`)
  await page.fill('#email', email)
  await page.fill('#password', PASSWORD)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'), { timeout: 90000 })
  return page
}

// Keep the session's broadcast fresh while we watch it.
const beat = setInterval(() => {
  db.from('live_sessions').update({ broadcast_last_seen_at: new Date().toISOString() }).eq('id', STAGE.sessionId).then(() => {})
}, 5000)

// A few other resellers watching, for the viewer count.
const watchers = []
for (const who of ['attic', 'thread', 'loop']) {
  const w = await signedIn(`${who}@demo.vintai.invalid`, { dsf: 1 })
  await w.goto(`${BASE}/live/${STAGE.sessionId}/watch`, { waitUntil: 'domcontentloaded' })
  watchers.push(w)
}

const page = await signedIn('buyer@demo.vintai.invalid')

async function settle(ms = 500) {
  await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(ms)
}

async function go(url) {
  await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 120000 })
  await settle(600)
}

// A bar pinned to the bottom of the screen (Buy now on phones), if any.
const FOOT_ATTR = 'data-tut-foot'
async function findFoot() {
  return page.evaluate((attr) => {
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if ((cs.position === 'sticky' || cs.position === 'fixed') && cs.bottom === '0px' && el.getBoundingClientRect().height > 0 && cs.display !== 'none') {
        el.setAttribute(attr, '')
        return true
      }
    }
    return false
  }, FOOT_ATTR)
}

// Saves the page as it is now. Full pages are tiles of TILE css px; `view`
// saves only what is on screen (menus, dialogs) at the current scroll. A
// bottom-pinned bar is saved on its own (foot) and left out of the tiles.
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
    if (await findFoot()) {
      const box = await page.locator(`[${FOOT_ATTR}]`).evaluate((el) => { const r = el.getBoundingClientRect(); return { y: Math.round(r.y), h: Math.round(r.height) } })
      // Its place at the bottom of the screen, whatever the scroll.
      const h = Math.min(box.h, VH)
      await page.screenshot({ path: `${OUT}/${name}-foot.jpg`, type: 'jpeg', quality: 92, clip: { x: 0, y: VH - h, width: VW, height: h } })
      state.foot = { file: `${name}-foot.jpg`, h }
      await page.locator(`[${FOOT_ATTR}]`).evaluate((el) => { el.style.visibility = 'hidden' })
    }
    const h = await page.evaluate(() => document.documentElement.scrollHeight)
    const tiles = []
    for (let y = 0, i = 0; y < h; y += TILE, i++) {
      const th = Math.min(TILE, h - y)
      const file = `${name}-${i}.jpg`
      await page.screenshot({ path: `${OUT}/${file}`, type: 'jpeg', quality: 92, fullPage: true, clip: { x: 0, y, width: VW, height: th } })
      tiles.push({ file, y, h: th })
    }
    if (state.foot) await page.locator(`[${FOOT_ATTR}]`).evaluate((el) => { el.style.visibility = ''; el.removeAttribute('data-tut-foot') })
    Object.assign(state, { h, tiles })
    await page.evaluate((y) => window.scrollTo(0, y), info.sy)
  }
  meta.states[name] = state
  console.log(`  ${name}${view ? ' (view)' : ''} ${state.h}px${state.foot ? ' +foot' : ''}`)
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

// Box of an element in the bottom-pinned bar: screen coordinates, fixed.
async function markFoot(name, key, locator) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await locator.waitFor({ state: 'visible', timeout: 30000 })
  const s = meta.states[name]
  meta.states[name].marks[key] = await locator.evaluate((el, [vh, fh]) => {
    const bar = el.closest('[data-tut-foot]') ?? el.parentElement
    const r = el.getBoundingClientRect()
    const b = bar.getBoundingClientRect()
    // Relative to the bar, placed at the bottom of the screen.
    return { x: Math.round(r.x), y: Math.round(vh - fh + (r.y - b.y)), w: Math.round(r.width), h: Math.round(r.height), fixed: true }
  }, [VH, s.foot.h])
}

async function withFootMarks(name, fn) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await findFoot()
  await fn()
  await page.evaluate(() => document.querySelector('[data-tut-foot]')?.removeAttribute('data-tut-foot'))
}

async function scrollTo(locator, offset = 160) {
  await locator.evaluate((el, off) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - off), offset)
  await page.waitForTimeout(200)
}

// Puts the camera picture where the live video would play, and hides the
// player chrome that only shows because nothing is streaming.
async function showCamera() {
  await page.evaluate((src) => {
    for (const v of document.querySelectorAll('video')) {
      const img = document.createElement('img')
      img.src = src
      img.setAttribute('data-camera', '')
      img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 40%;z-index:1'
      v.parentElement.style.position = 'relative'
      v.parentElement.appendChild(img)
      v.style.visibility = 'hidden'
    }
    for (const el of document.querySelectorAll('p, span, div')) {
      const t = el.textContent.trim()
      if (el.children.length === 0 && /^connecting/i.test(t)) el.style.display = 'none'
    }
  }, CAMERA)
  await page.waitForFunction(() => [...document.querySelectorAll('img[data-camera]')].every((i) => i.complete))
  await page.waitForTimeout(300)
}

async function publishGrade() {
  const env = Object.fromEntries(fs.readFileSync(path.resolve(ROOT, '../../.env.local'), 'utf8').split('\n').filter((l) => /^LIVE_ROOMS_/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
  const { data: job } = await db.from('grading_jobs').select('id, status, observed_grade, assessment_status, confidence, assessment, defects_found, uncertainty_reason, verification_result, verification_reason, failure_reason').eq('presentation_id', STAGE.presentationId).single()
  const { id, ...result } = job
  const res = await fetch(`${env.LIVE_ROOMS_URL}/rooms/${STAGE.sessionId}/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.LIVE_ROOMS_PUBLISH_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'grading', at: new Date().toISOString(), grading: { status: 'result', presentationId: STAGE.presentationId, gradingJobId: id, result } }),
  })
  console.log('   grade published', res.status)
}

const menuButton = () => page.getByRole('button', { name: 'Open navigation menu' })
const mobileNav = () => page.locator('nav[aria-label="Main"]').last()
const save = () => fs.writeFileSync(META, JSON.stringify(meta, null, 1))

async function openMenu(name, link) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await menuButton().click()
  await settle(300)
  await snap(name, { view: true })
  console.log('   menu:', (await mobileNav().getByRole('link').allInnerTexts()).join(' | '))
  await mark(name, 'link', mobileNav().getByRole('link', { name: link, exact: true }))
  await mobileNav().getByRole('link', { name: link, exact: true }).click()
}

// ---------------------------------------------------------------- Ch1 Finding bales
console.log('Ch1 find')
await go('/reseller')
await snap('r1-dash')
await mark('r1-dash', 'menu', menuButton())
await mark('r1-dash', 'stats', page.getByText('Total Spent').locator('xpath=ancestor::*[contains(@class,"grid")][1]'))
await mark('r1-dash', 'recent', page.getByRole('heading', { name: 'Recent Orders' }).locator('xpath=..'))

await openMenu('r1-menu', 'Listings')
await page.waitForURL('**/listings')
await settle(1000)
await snap('r1-listings')
await mark('r1-listings', 'search', page.locator('main form').filter({ has: page.getByRole('button', { name: 'Search' }) }).first())
const chips = page.getByRole('button', { name: /^Category/ }).locator('xpath=..')
await mark('r1-listings', 'filters', chips)
await mark('r1-listings', 'category', page.getByRole('button', { name: /^Category/ }))
const card = page.locator(`main a[href="/listings/${STAGE.leatherListingId}"]`).first()
await mark('r1-listings', 'card', card.locator('xpath=ancestor-or-self::*[.//img][1]'))
if (await card.getByText(/live now/i).count()) await mark('r1-listings', 'live', card.getByText(/live now/i).first())
else console.log('   (no LIVE NOW badge on the card)')

await page.getByRole('button', { name: /^Category/ }).click()
await settle(500)
await snap('r1-category', { view: true })
const jackets = page.getByText('Jackets & Coats', { exact: true }).last()
await mark('r1-category', 'option', jackets)
await page.keyboard.press('Escape')
await settle(400)
// Make sure the sheet is gone.
if (await page.getByText('Jackets & Coats', { exact: true }).last().isVisible().catch(() => false)) {
  await page.mouse.click(VW / 2, 100)
  await settle(400)
}
save()

await card.click()
await page.waitForURL(`**/listings/${STAGE.leatherListingId}`)
await settle(1200)
await snap('r1-listing')
await mark('r1-listing', 'photos', page.locator('main img').first())
await mark('r1-listing', 'title', page.getByRole('heading', { name: LEATHER }))
await mark('r1-listing', 'price', page.getByText('Wholesale per bale').locator('xpath=..'))
await mark('r1-listing', 'perpiece', page.getByText(/\/ piece/).first())
await mark('r1-listing', 'available', page.getByText('Available', { exact: true }).first().locator('xpath=..'))
await mark('r1-listing', 'grade', page.getByText('Declared grade').locator('xpath=ancestor::*[contains(@class,"grid")][1]'))
await mark('r1-listing', 'reviews', page.getByRole('heading', { name: 'Listing reviews' }).locator('xpath=..'))
await mark('r1-listing', 'more', page.getByRole('heading', { name: /More from/ }))
await mark('r1-listing', 'seller', page.getByText('Sold by').first())
if (meta.states['r1-listing'].foot) {
  await withFootMarks('r1-listing', async () => {
    await markFoot('r1-listing', 'buy', page.locator('[data-tut-foot]').getByRole('button', { name: /buy now/i }))
    await markFoot('r1-listing', 'qty', page.locator('[data-tut-foot]').getByRole('button', { name: /increase|\+/i }).first().locator('xpath=..'))
  })
}
save()

await openMenu('r1-menu2', 'Suppliers')
await page.waitForURL('**/suppliers')
await settle(1200)
await snap('r1-suppliers')
await mark('r1-suppliers', 'search', page.getByPlaceholder(/search suppliers/i).locator('xpath=ancestor::form[1]'))
await mark('r1-suppliers', 'livenow', page.getByRole('link', { name: 'Live now', exact: true }).or(page.getByRole('button', { name: 'Live now', exact: true })).first())
const supCard = page.locator(`main a[href="/suppliers/${STAGE.supplierId}"]`).first()
await mark('r1-suppliers', 'card', supCard.locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('r1-suppliers', 'name', supCard)
await supCard.click()
await page.waitForURL(`**/suppliers/${STAGE.supplierId}`)
await settle(1200)
await snap('r1-supplier')
await mark('r1-supplier', 'head', page.getByRole('heading', { level: 1 }).locator('xpath=ancestor::*[.//*[contains(text(),"NR")]][1]'))
await mark('r1-supplier', 'session', page.getByRole('heading', { name: /Live session/ }).locator('xpath=..'))
await mark('r1-supplier', 'listings', page.getByRole('heading', { name: /Listings$/ }))
save()

// ---------------------------------------------------------------- Ch2 Watching live and buying
console.log('Ch2 live & buy')
await openMenu('r2-menu', 'Live')
await page.waitForURL('**/live')
await settle(1200)
await snap('r2-live')
const sessionCard = page.locator(`main a[href*="${STAGE.sessionId}"]`).first()
await mark('r2-live', 'session', sessionCard)
await mark('r2-live', 'browse', page.getByRole('heading', { name: 'Browse Listings' }))

await sessionCard.click()
await page.waitForURL('**/watch')
await settle(2500)
if (!(await page.getByText('AI Verification').isVisible().catch(() => false))) {
  await publishGrade()
  await page.getByText('AI Verification').waitFor({ timeout: 20000 }).catch(() => console.log('   !! no grade overlay'))
}
await page.getByText(/\d+ watching/).first().waitFor({ timeout: 20000 }).catch(() => {})
await settle(800)
await showCamera()
await snap('r2-watch')
await mark('r2-watch', 'video', page.locator('img[data-camera]').locator('xpath=..'))
await mark('r2-watch', 'grade', page.getByText('AI Verification').locator('xpath=ancestor::*[contains(@class,"rounded-xl")][1]'))
await mark('r2-watch', 'watching', page.getByText(/\d+ watching/).first())
await mark('r2-watch', 'onscreen', page.getByText(/on screen now/i).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
if (meta.states['r2-watch'].foot) {
  await withFootMarks('r2-watch', async () => {
    await markFoot('r2-watch', 'buy', page.locator('[data-tut-foot]').getByRole('button', { name: /buy now/i }).or(page.locator('[data-tut-foot]').getByRole('link', { name: /buy now/i })).first())
  })
}
save()

const buy = page.getByRole('button', { name: /buy now/i }).or(page.getByRole('link', { name: /buy now/i })).last()
await buy.click()
await page.waitForURL('**/checkout/listing/**', { timeout: 60000 })
await settle(1200)
await snap('r2-checkout')
await mark('r2-checkout', 'summary', page.getByText(LEATHER).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('r2-checkout', 'back', page.getByText(/back to live/i).first())
const fieldBox = (id) => page.locator(`#${id}`).locator('xpath=ancestor::*[label][1]')
for (const id of ['recipientName', 'country', 'phone', 'addressLine1', 'city', 'postalCode']) await mark('r2-checkout', id, fieldBox(id))
await page.locator('#recipientName').fill(SHIP.name)
await page.locator('#country').selectOption({ label: SHIP.country })
await page.waitForTimeout(300)
await snap('r2-checkout-who')
await page.locator('#phone').fill(SHIP.phone)
await page.locator('#addressLine1').fill(SHIP.line1)
await page.locator('#city').fill(SHIP.city)
await page.locator('#postalCode').fill(SHIP.postcode)
await page.waitForTimeout(500)
await snap('r2-checkout-filled')
for (const id of ['recipientName', 'country', 'phone', 'addressLine1', 'city', 'postalCode']) await mark('r2-checkout-filled', id, fieldBox(id))
await mark('r2-checkout-filled', 'continue', page.getByRole('button', { name: /continue to payment/i }))
save()

// Locally there's no Stripe: the order is recorded as paid, as the payment
// webhook would, and the real result page is shown.
const { data: listingRow } = await db.from('listings').select('id, title, price, available_quantity').eq('id', STAGE.leatherListingId).single()
const { data: order, error: orderError } = await db.from('orders').insert({
  listing_id: listingRow.id, buyer_id: STAGE.buyerId, quantity: 1, unit_price: listingRow.price, total_price: listingRow.price,
  listing_title: listingRow.title, status: 'Paid', stripe_payment_intent_id: 'pi_res_live', inventory_claimed_at: new Date().toISOString(),
  recipient_name: SHIP.name, phone: '+44 7911 123456', address: SHIP.line1, city: SHIP.city, postal_code: SHIP.postcode, country: 'GB', address_recognized: true,
}).select('id, order_number').single()
if (orderError) throw orderError
console.log('   order', order.order_number)
await db.from('listings').update({ available_quantity: listingRow.available_quantity - 1 }).eq('id', listingRow.id)
await go(`/checkout/${order.id}`)
await snap('r2-confirmed')
await mark('r2-confirmed', 'result', page.getByText('Order confirmed').locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('r2-confirmed', 'back', page.getByText(/back to marketplace/i))
meta.order = order.order_number
save()

// ---------------------------------------------------------------- Ch3 Your orders
console.log('Ch3 orders')
await openMenu('r3-menu', 'My Orders')
await page.waitForURL('**/reseller/orders')
await settle(1000)
await snap('r3-orders')
await mark('r3-orders', 'filters', page.getByRole('link', { name: 'Pending Payment' }).or(page.getByRole('button', { name: 'Pending Payment' })).first().locator('xpath=..'))
await mark('r3-orders', 'search', page.getByPlaceholder(/order number/i).locator('xpath=ancestor::form[1]'))
const row = (num) => page.locator('main a').filter({ hasText: num }).first()
await mark('r3-orders', 'new', row(order.order_number))
await mark('r3-orders', 'status', row(order.order_number).getByText('Paid', { exact: true }))

// The supplier ships it (their side was the supplier tutorial).
await db.from('orders').update({ status: 'Shipped' }).eq('id', order.id)
await go('/reseller/orders')
await snap('r3-orders-shipped')
await mark('r3-orders-shipped', 'new', row(order.order_number))
await mark('r3-orders-shipped', 'status', row(order.order_number).getByText('Shipped', { exact: true }))

await row(order.order_number).click()
await page.waitForURL(`**/reseller/orders/${order.id}`)
await settle(1000)
await snap('r3-order')
await mark('r3-order', 'head', page.getByText(`ORDER ${order.order_number}`, { exact: false }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('r3-order', 'timeline', page.getByText('Order status', { exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('r3-order', 'shipto', page.getByText('Shipping to', { exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('r3-order', 'completion', page.getByText('Completion', { exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
const complete = page.getByRole('button', { name: /mark as completed/i })
await mark('r3-order', 'complete', complete)
save()

await scrollTo(complete, 420)
await complete.click()
await page.getByRole('alertdialog').waitFor()
await settle(400)
await snap('r3-confirm', { view: true })
const confirmBtn = page.getByRole('alertdialog').getByRole('button', { name: /confirm/i })
await mark('r3-confirm', 'confirm', confirmBtn)
await mark('r3-confirm', 'dialog', page.getByRole('alertdialog'))
await confirmBtn.click()
await page.getByRole('alertdialog').waitFor({ state: 'detached' })
await page.getByText('Review this purchase').waitFor({ timeout: 30000 })
await settle(1200)
await snap('r3-completed')
await mark('r3-completed', 'head', page.getByText(`ORDER ${order.order_number}`, { exact: false }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
await mark('r3-completed', 'timeline', page.getByText('Order status', { exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
const reviewCard = page.getByText('Review this purchase').locator('xpath=ancestor::*[contains(@class,"rounded")][1]')
await mark('r3-completed', 'review', reviewCard)
const stars = (name) => page.locator(`input[name=${name}]`).locator('xpath=..')
await mark('r3-completed', 'lstars', page.locator('fieldset').filter({ has: page.locator('input[name=listing_rating]') }))
await mark('r3-completed', 'ltext', page.locator('textarea[name=listing_text]'))
await mark('r3-completed', 'sstars', page.locator('fieldset').filter({ has: page.locator('input[name=supplier_rating]') }))
await mark('r3-completed', 'stext', page.locator('textarea[name=supplier_text]'))
await mark('r3-completed', 'l5', stars('listing_rating').nth(4))
await mark('r3-completed', 's5', stars('supplier_rating').nth(4))
save()

await stars('listing_rating').nth(4).click()
await page.waitForTimeout(300)
await snap('r3-review-lstar')
await page.locator('textarea[name=listing_text]').fill('Exactly as graded on the live. Great hides, two need a clean.')
await page.waitForTimeout(300)
await snap('r3-review-listing')
await stars('supplier_rating').nth(4).click()
await page.waitForTimeout(300)
await snap('r3-review-sstar')
await page.locator('textarea[name=supplier_text]').fill('Well packed and shipped fast.')
await page.waitForTimeout(300)
await snap('r3-review-filled')
await mark('r3-review-filled', 'post', page.getByRole('button', { name: /post review/i }))
await mark('r3-review-filled', 'lstars', page.locator('fieldset').filter({ has: page.locator('input[name=listing_rating]') }))
await mark('r3-review-filled', 'sstars', page.locator('fieldset').filter({ has: page.locator('input[name=supplier_rating]') }))
await page.getByRole('button', { name: /post review/i }).click()
await page.getByRole('button', { name: /post review/i }).waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
await settle(1500)
await snap('r3-reviewed')
const posted = page.getByText(/your review|thanks|posted/i).first()
if (await posted.count()) await mark('r3-reviewed', 'posted', posted.locator('xpath=ancestor::*[contains(@class,"rounded")][1]'))
save()

clearInterval(beat)
for (const w of watchers) await w.context().close()
await browser.close()
console.log('Wrote', path.relative(ROOT, META))
