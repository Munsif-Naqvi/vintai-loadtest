// Walks through the whole flow once, invisibly, and saves a sharp full-screen
// screenshot of every step for the promo video (demo/promo). No recording,
// nothing to click. Takes about 3 minutes.
//
//   npm run capture                 (resets stock first, then captures)
//   node capture.mjs --no-grading   skip the AI grading shots
//   node capture.mjs --headed       watch it happen
//
// Output: demo/out/shots/*.png and demo/out/shots/shots.json. The JSON
// records where the important parts of each page are (item card, Buy Now,
// grading result, ...) so the video can zoom straight to them.
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { loadEnv, hasFlag, fail, OUT_DIR } from './lib/env.mjs'
import { BUYER, SUPPLIERS } from './data.mjs'
import { signIn, waitForVideoPlaying, fillStripeCard, installFakeCamera, showOnCamera } from './lib/app.mjs'

const env = loadEnv()
const APP = env.appUrl
const WITH_GRADING = !hasFlag('no-grading')
const SHOTS_DIR = path.join(OUT_DIR, 'shots')
const VIEWPORT = { width: 1920, height: 1080 }
const SCALE = 2

const accountsFile = path.join(OUT_DIR, 'accounts.json')
if (!fs.existsSync(accountsFile)) fail('Run `npm run seed` first.')
const accounts = JSON.parse(fs.readFileSync(accountsFile, 'utf8'))
const heroSupplier = SUPPLIERS.find((s) => s.hero)
const heroListing = SUPPLIERS.flatMap((s) => s.listings).find((l) => l.hero)
// Shown on camera first, so the video can show the switch to the hero bale.
const openerListing = heroSupplier.listings.find((l) => l.key === 'nike-sweatshirts') ?? heroSupplier.listings.find((l) => !l.hero)
const supplierAccount = accounts.suppliers[heroSupplier.key]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`)

fs.rmSync(SHOTS_DIR, { recursive: true, force: true })
fs.mkdirSync(SHOTS_DIR, { recursive: true })
const manifest = { viewport: VIEWPORT, scale: SCALE, heroListing: heroListing.title, supplier: heroSupplier.displayName, shots: [] }

// Hides scrollbars, the Next.js dev badge and toasts' animations so stills look clean.
const cleanCss = `
  ::-webkit-scrollbar{display:none!important}
  html{scrollbar-width:none!important}
  nextjs-portal{display:none!important}
  *{caret-color:transparent!important}`

async function newWindow({ camera }) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE, locale: 'en-GB', timezoneId: 'Europe/London' })
  await context.addInitScript((css) => {
    const add = () => {
      const style = document.createElement('style')
      style.textContent = css
      document.head.appendChild(style)
    }
    if (document.head) add()
    else document.addEventListener('DOMContentLoaded', add)
  }, cleanCss)
  if (camera) await installFakeCamera(context, APP)
  return context.newPage()
}

// Document-relative box of an element, in CSS pixels.
async function boxOf(locator) {
  try {
    await locator.first().waitFor({ state: 'visible', timeout: 4000 })
    return await locator.first().evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) }
    })
  } catch {
    return null
  }
}

// Saves the whole page (top to bottom) plus the boxes of the named parts.
async function shot(page, id, side, label, parts = {}) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await sleep(600)
  const boxes = {}
  for (const [name, locator] of Object.entries(parts)) {
    const box = await boxOf(locator)
    if (box) boxes[name] = box
  }
  const file = `${id}.png`
  await page.screenshot({ path: path.join(SHOTS_DIR, file), fullPage: true })
  const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))
  manifest.shots.push({ id, side, label, file, page: size, boxes })
  fs.writeFileSync(path.join(SHOTS_DIR, 'shots.json'), JSON.stringify(manifest, null, 2))
  log(`  📸 ${id}  ${label}${Object.keys(boxes).length ? `  [${Object.keys(boxes).join(', ')}]` : ''}`)
}

const browser = await chromium.launch({
  headless: !hasFlag('headed'),
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'],
})
const S = await newWindow({ camera: true })
const B = await newWindow({ camera: false })
const heroText = (page) => page.getByText(heroListing.title)
const presentButton = (listing) =>
  S.locator('li').filter({ hasText: listing.title }).first().getByRole('button', { name: 'Present' })

// The item normally reaches the buyer through the live room within a second.
// If that update doesn't arrive, a reload reads the current item from the server.
async function waitForBuyerItem(listing = heroListing) {
  const text = B.getByText(listing.title).first()
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (await text.isVisible({ timeout: 10000 }).catch(() => false)) return
    log(`  (item not on the buyer page yet, reloading ${attempt}/3)`)
    await B.reload()
    await waitForVideoPlaying(B, 20000).catch(() => {})
  }
  await text.waitFor({ timeout: 10000 })
}

// Presents a listing and waits until the supplier page shows it on screen.
async function presentListing(listing) {
  await presentButton(listing).click()
  await S.locator('li').filter({ hasText: 'Presenting now' }).filter({ hasText: listing.title }).first()
    .waitFor({ timeout: 30000 })
    .catch(() => S.getByText('Presenting now').first().waitFor({ timeout: 30000 }))
  await sleep(1000)
}

try {
  log('Signing in…')
  await Promise.all([
    signIn(S, APP, supplierAccount.email, supplierAccount.password),
    signIn(B, APP, accounts.buyer.email, accounts.buyer.password),
  ])

  // Buyer browsing ------------------------------------------------------------
  log('Buyer: browsing')
  await B.goto(`${APP}/`)
  await shot(B, '01-buyer-home', 'buyer', 'Marketplace home', { hero: heroText(B) })
  await B.goto(`${APP}/listings`)
  await shot(B, '02-buyer-listings', 'buyer', 'All listings', { hero: heroText(B) })
  await B.goto(`${APP}/suppliers`)
  await shot(B, '03-buyer-suppliers', 'buyer', 'Supplier directory', { supplier: B.getByText(heroSupplier.displayName) })
  await B.goto(`${APP}/listings/${accounts.heroListingId}`)
  await shot(B, '04-buyer-listing', 'buyer', 'Listing page', {
    title: B.getByRole('heading', { name: heroListing.title }),
    buy: B.getByRole('button', { name: /Buy now/i }),
    image: B.locator('main img'),
  })

  // Supplier workspace -----------------------------------------------------
  log('Supplier: dashboard and listings')
  await S.goto(`${APP}/supplier`)
  await shot(S, '05-supplier-dashboard', 'supplier', 'Supplier dashboard')
  await S.goto(`${APP}/supplier/listings`)
  await shot(S, '06-supplier-listings', 'supplier', 'Supplier listings', { hero: heroText(S) })

  // Going live ---------------------------------------------------------------
  log('Supplier: going live')
  await S.goto(`${APP}/supplier/live-sessions`)
  await S.locator('#go-live-title').fill("Carhartt & Levi's drop, live now")
  await shot(S, '07-supplier-go-live', 'supplier', 'Go live form', {
    form: S.locator('form').filter({ has: S.locator('#go-live-title') }),
    button: S.getByRole('button', { name: 'Go Live Now' }),
  })
  await S.getByRole('button', { name: 'Go Live Now' }).click()
  await S.getByText('Broadcast ingest details').waitFor({ timeout: 30000 })
  await S.goto(`${APP}/supplier/live-sessions`)
  // Open the live session's workspace by its address rather than a click, which
  // can land before the page is interactive and do nothing.
  const present = S.getByRole('link', { name: /^Present$/ }).first()
  await present.waitFor({ timeout: 30000 })
  await S.goto(new URL(await present.getAttribute('href'), APP).toString())
  await S.waitForURL(/\/supplier\/live-sessions\/[^/]+\/present/, { timeout: 30000 })
  const sessionId = S.url().match(/live-sessions\/([^/]+)\/present/)[1]
  await showOnCamera(S, APP, 'bale', `${heroSupplier.displayName} Live`)
  const enable = S.getByRole('button', { name: 'Enable Camera' })
  if (await enable.isVisible({ timeout: 15000 }).catch(() => false)) await enable.click()
  await S.getByRole('button', { name: /Start Broadcasting/i }).click({ timeout: 30000 })
  await S.getByText('Live, broadcasting').waitFor({ timeout: 60000 })
  await sleep(1500)

  // Something is on screen before any buyer arrives, so the Live page and the
  // watch page are never empty.
  log(`Supplier: presenting ${openerListing.title}`)
  await showOnCamera(S, APP, openerListing.key, openerListing.title)
  await presentListing(openerListing)
  await shot(S, '08-supplier-live', 'supplier', 'Broadcasting, first bale on screen', {
    video: S.locator('video'),
    status: S.getByText('Live, broadcasting'),
    active: S.locator('li').filter({ hasText: 'Presenting now' }),
    presentHero: presentButton(heroListing),
  })

  // Buyer joins ----------------------------------------------------------------
  log('Buyer: joining')
  await B.goto(`${APP}/live`)
  await B.getByText(/Now presenting/).first().waitFor({ timeout: 15000 }).catch(() => log('  (Live card shows nothing presenting)'))
  await sleep(1000)
  await shot(B, '09-buyer-live-now', 'buyer', 'Live now', { card: B.locator(`a[href="/live/${sessionId}/watch"]`) })
  await B.goto(`${APP}/live/${sessionId}/watch`)
  await waitForVideoPlaying(B).catch(() => log('  (buyer video not playing yet)'))
  await waitForBuyerItem(openerListing)
  await sleep(2500)
  await shot(B, '10-buyer-watching', 'buyer', 'Watching, first bale', {
    video: B.locator('video'),
    item: B.getByText(openerListing.title),
  })

  // Switch to the hero listing ------------------------------------------------
  log('Supplier: switching to the hero bale')
  await showOnCamera(S, APP, 'bale', heroListing.title)
  await presentListing(heroListing)
  await shot(S, '11-supplier-presenting', 'supplier', 'Presenting the hero bale', {
    video: S.locator('video'),
    active: S.locator('li').filter({ hasText: 'Presenting now' }),
    grading: S.getByRole('button', { name: 'Start AI grading' }),
  })
  await waitForBuyerItem()
  await sleep(1500)
  await shot(B, '12-buyer-item', 'buyer', 'Item appears for buyers', {
    video: B.locator('video'),
    item: heroText(B),
    stock: B.getByText('Available', { exact: true }).locator('xpath=..'),
    buy: B.getByRole('button', { name: /Buy now/i }).filter({ visible: true }),
  })

  // AI grading -------------------------------------------------------------------
  if (WITH_GRADING) {
    log('Supplier: AI grading')
    await showOnCamera(S, APP, 'front', 'Full front')
    await S.getByRole('button', { name: 'Start AI grading' }).click()
    const capture = S.getByRole('button', { name: 'Capture' })
    await capture.waitFor({ timeout: 30000 })
    await sleep(1500)
    await shot(S, '13-supplier-grading-capture', 'supplier', 'Capturing grading shots', { video: S.locator('video'), panel: capture })
    await capture.click()
    await S.getByText(/Shot 2 of 3/).waitFor({ timeout: 30000 })
    await showOnCamera(S, APP, 'detail', 'Close-up detail')
    await sleep(1500)
    await capture.click()
    await S.getByText(/Shot 3 of 3/).waitFor({ timeout: 30000 })
    await showOnCamera(S, APP, 'back', 'Full back')
    await sleep(1500)
    await capture.click()
    await S.getByRole('button', { name: 'Start Analysis' }).click({ timeout: 30000 })
    await sleep(800)
    await shot(B, '14-buyer-grading-started', 'buyer', 'Buyers see grading start', { video: B.locator('video'), item: heroText(B) })
    await S.getByRole('button', { name: 'Done' }).waitFor({ timeout: 120000 })
    await showOnCamera(S, APP, 'bale', `${heroSupplier.displayName} Live`)
    await sleep(1000)
    await shot(S, '15-supplier-grading-result', 'supplier', 'Grading result', {
      result: S.getByText(/Observed: Grade|Uncertain result/).locator('xpath=ancestor::div[2]'),
    })
    // The result reaches buyers through the live room; reload once if it's late.
    const observed = B.getByText('Observed', { exact: true }).first()
    if (!(await observed.isVisible({ timeout: 15000 }).catch(() => false))) {
      log('  (grade not on the buyer page yet, reloading)')
      await B.reload()
      await waitForVideoPlaying(B, 20000).catch(() => {})
      await observed.waitFor({ timeout: 15000 }).catch(() => log('  ⚠ buyer page never showed the grade'))
    }
    await sleep(1500)
    await shot(B, '16-buyer-grading-result', 'buyer', 'Buyers see the verified grade', {
      result: B.getByText('Observed', { exact: true }).locator('xpath=ancestor::div[3]'),
      video: B.locator('video'),
      item: heroText(B),
    })
    await S.getByRole('button', { name: 'Done' }).click()
  }

  // Buy Now -------------------------------------------------------------------------
  log('Buyer: buying')
  const watchUrl = B.url()
  await B.getByRole('button', { name: /Buy now/i }).filter({ visible: true }).first().click()
  await B.waitForURL(/\/checkout\//, { timeout: 30000 })
  const ship = BUYER.shipping
  await B.locator('#recipientName').fill(ship.recipientName)
  await B.locator('#country').selectOption(ship.country)
  await B.locator('#phone').fill(ship.phone)
  await B.locator('#addressLine1').fill(ship.addressLine1)
  await B.locator('#city').fill(ship.city)
  await B.locator('#postalCode').fill(ship.postalCode)
  await B.locator('#phone').blur()
  await shot(B, '17-buyer-checkout', 'buyer', 'Checkout', {
    form: B.locator('fieldset').first(),
    next: B.getByRole('button', { name: 'Continue to Payment' }),
  })
  await B.getByRole('button', { name: 'Continue to Payment' }).click()
  await fillStripeCard(B)
  await sleep(1000)
  await shot(B, '18-buyer-payment', 'buyer', 'Payment', {
    pay: B.getByRole('button', { name: /Pay \/ Authorize/ }),
    card: B.locator('iframe[title*="Secure payment" i], iframe[name^="__privateStripeFrame"]'),
  })
  // Pay, and click again if the first click didn't start the payment.
  const pay = B.getByRole('button', { name: /Pay \/ Authorize/ })
  const outcome = B.getByText(/Order confirmed|Payment could not be completed/).first()
  let paid = false
  for (let attempt = 1; attempt <= 3 && !paid; attempt++) {
    if (await pay.isEnabled().catch(() => false)) await pay.click().catch(() => {})
    paid = await outcome.waitFor({ timeout: 30000 }).then(() => true, () => false)
    if (!paid) log(`  (no payment result yet, attempt ${attempt}/3)`)
  }
  if (paid) {
    await sleep(1000)
    await shot(B, '19-buyer-confirmed', 'buyer', 'Order confirmed', { confirmed: B.getByText('Order confirmed').locator('xpath=ancestor::div[2]') })
    // Back on the stream, the stock has gone down by one for every buyer.
    await B.goto(watchUrl)
    await waitForVideoPlaying(B, 20000).catch(() => {})
    await waitForBuyerItem().catch(() => {})
    await sleep(2000)
    await shot(B, '19b-buyer-stock-after', 'buyer', 'Stock after the sale', {
      video: B.locator('video'),
      item: heroText(B),
      stock: B.getByText('Available', { exact: true }).locator('xpath=..'),
      buy: B.getByRole('button', { name: /Buy now/i }).filter({ visible: true }),
    })
  } else {
    log('  ⚠ payment never confirmed; skipping that shot (is `stripe listen` running?)')
    await B.screenshot({ path: path.join(OUT_DIR, 'payment-stuck.png') }).catch(() => {})
  }

  // Supplier fulfils ------------------------------------------------------------
  log('Supplier: orders')
  await S.goto(`${APP}/supplier/orders`)
  await shot(S, '20-supplier-new-order', 'supplier', 'New order', {
    order: S.getByRole('button', { name: 'Mark as Shipped' }).locator('xpath=ancestor::*[self::li or self::tr or self::article][1]'),
    ship: S.getByRole('button', { name: 'Mark as Shipped' }),
  })
  const shipBtn = S.getByRole('button', { name: 'Mark as Shipped' }).first()
  if (await shipBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await shipBtn.click()
    await S.getByRole('button', { name: 'Confirm' }).click()
    await S.getByRole('alertdialog').waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
    await S.getByText('Shipped', { exact: true }).first().waitFor({ timeout: 30000 }).catch(() => {})
    await S.reload()
    await sleep(800)
    await shot(S, '21-supplier-shipped', 'supplier', 'Marked as shipped', {
      shipped: S.getByText('Shipped', { exact: true }),
    })
  } else log('  ⚠ no order to ship (payment not confirmed), skipping')
  await B.goto(`${APP}/reseller/orders`)
  await shot(B, '22-buyer-orders', 'buyer', 'Buyer order tracking', {
    order: B.getByText(heroListing.title).locator('xpath=ancestor::*[self::li or self::tr or self::article or self::a][1]'),
    status: B.getByText(/^Shipped$/),
  })

  log(`Done. ${manifest.shots.length} shots in demo/out/shots`)
} catch (error) {
  log(`✖ Stopped: ${error.message.split('\n')[0]}`)
  await S.screenshot({ path: path.join(OUT_DIR, 'failed-supplier.png') }).catch(() => {})
  await B.screenshot({ path: path.join(OUT_DIR, 'failed-buyer.png') }).catch(() => {})
  log(`  ${manifest.shots.length} shots saved so far; failure screenshots in demo/out/`)
  process.exitCode = 1
} finally {
  await browser.close()
}
