// Captures the real VintAI pages the promo is built from: full-page 2x
// textures, element cutouts and src/live-layout.json (every element's box in
// page coordinates). Follows the video-shotcraft capture template, with
// Playwright (the demo kit's browser) and sign-in.
//
//   cd demo && npm run seed && node shotcraft/stage/live-state.mjs --heartbeat &
//   cd shotcraft && node scripts/capture.mjs
//
// Needs the app on localhost:3000 with the staged state (shotcraft/stage/state.json).
// The live player shows the camera photo: there is no real stream locally,
// so the photo is put where the video would be.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const OUT = path.join(ROOT, 'public/textures')
const LAYOUT = path.join(ROOT, 'src/live-layout.json')
const STATE = JSON.parse(fs.readFileSync(path.join(ROOT, 'stage/state.json'), 'utf8'))
const BASE = 'http://localhost:3000'
const PASSWORD = 'Demo-Only-Password-1!'
const VIEWPORT = { width: 1920, height: 1080 }
const CAMERA = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, 'stage/photos/leather-front.jpg')).toString('base64')

fs.mkdirSync(OUT, { recursive: true })

// No scrollbars, no Next.js dev badge, no caret; animations finished.
const CLEAN_CSS = `
  ::-webkit-scrollbar{display:none!important}
  html{scrollbar-width:none!important}
  nextjs-portal{display:none!important}
  *{caret-color:transparent!important}
  *,*::before,*::after{animation-play-state:paused!important;transition:none!important}`

// CHROMIUM_PATH: a local Chromium when Playwright's own download is missing.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const layout = { pageW: VIEWPORT.width }

async function context(email) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, locale: 'en-GB', timezoneId: 'Europe/London' })
  await ctx.addInitScript((css) => {
    const add = () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s) }
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add)
  }, CLEAN_CSS)
  const page = await ctx.newPage()
  if (email) {
    await page.goto(`${BASE}/sign-in`)
    await page.fill('#email', email)
    await page.fill('#password', PASSWORD)
    await page.getByRole('button', { name: /^sign in$/i }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'), { timeout: 60000 })
  }
  return page
}

async function open(page, url, waitMs = 0) {
  await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 120000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600 + waitMs)
}

// Box of an element in full-page coordinates.
const boxOf = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }
  })

async function full(page, name) {
  await page.evaluate(() => window.scrollTo(0, 0))
  const pageH = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.screenshot({ path: `${OUT}/${name}-full.png`, fullPage: true })
  console.log(`  ${name}-full (${pageH}px)`)
  return pageH
}

async function cutout(locator, file, { transparent = false } = {}) {
  await locator.screenshot({ path: `${OUT}/${file}.png`, omitBackground: transparent })
  return boxOf(locator)
}

// Puts the camera picture where the live video would play, and hides the
// player chrome that only shows because nothing is streaming.
async function showCamera(page) {
  await page.evaluate((src) => {
    for (const v of document.querySelectorAll('video')) {
      const img = document.createElement('img')
      img.src = src
      img.setAttribute('data-camera', '')
      img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 42%;z-index:1'
      v.parentElement.style.position = 'relative'
      v.parentElement.appendChild(img)
      v.style.visibility = 'hidden'
    }
    for (const el of document.querySelectorAll('p, span, div')) {
      const t = el.textContent.trim()
      if (el.children.length === 0 && (/^connecting/i.test(t) || t === 'Not broadcasting' || t === 'Enable Camera')) el.style.visibility = 'hidden'
    }
    for (const b of document.querySelectorAll('button')) if (/enable camera/i.test(b.textContent)) b.style.visibility = 'hidden'
    // Supplier side: the "broadcast interrupted" notice only appears because no stream runs here.
    for (const el of document.querySelectorAll('div, p')) {
      if (el.children.length < 2 && /^Broadcast interrupted/.test(el.textContent.trim())) el.style.display = 'none'
    }
  }, CAMERA)
  await page.waitForFunction(() => [...document.querySelectorAll('img[data-camera]')].every((i) => i.complete))
  await page.waitForTimeout(300)
}

const textEl = (page, text) => page.locator(`text=${text}`).first()

// 1. Marketplace (signed out, as a visitor sees it) -----------------------
{
  console.log('listings')
  const page = await context(null)
  await open(page, '/listings', 800)
  const cards = page.locator('main a[href^="/listings/"]')
  const n = await cards.count()
  const entry = { pageH: await full(page, 'listings'), cards: [] }
  for (let i = 0; i < n; i++) {
    const card = cards.nth(i)
    const title = (await card.locator('h3, h2, p').first().textContent())?.trim() ?? ''
    entry.cards.push({ title, ...(await cutout(card, `card-${i}`)) })
  }
  // The grid without cards: the plate the dealt cards land on.
  await page.evaluate(() => document.querySelectorAll('main a[href^="/listings/"]').forEach((a) => (a.style.visibility = 'hidden')))
  await page.screenshot({ path: `${OUT}/listings-empty.png`, fullPage: true })
  layout.listings = entry
  await page.context().close()

  // The hero bale again at 4x: the spotlight pushes in to 2.6x (Q2).
  const ctx4 = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 4, locale: 'en-GB' })
  await ctx4.addInitScript((css) => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s) }), CLEAN_CSS)
  const p4 = await ctx4.newPage()
  await open(p4, '/listings', 800)
  await p4.locator('main a[href^="/listings/"]').first().screenshot({ path: `${OUT}/card-0-4x.png` })
  await ctx4.close()
}

// The full listings page is 5756px tall at 2x, over the 4096px texture limit:
// keep a sharp 2x top for the spotlight and a 1.4x whole page for the deal.
execFileSync('python3', ['-I', path.join(HERE, 'split-listings.py'), OUT], { stdio: 'inherit' })

// 2. Buyer in the live room -----------------------------------------------
{
  console.log('watch')
  const page = await context('buyer@demo.vintai.invalid')
  await open(page, `/live/${STATE.sessionId}/watch`, 2500)
  await showCamera(page)
  const video = page.locator('img[data-camera]').first()
  const ai = textEl(page, 'AI VERIFICATION').locator('xpath=ancestor::div[contains(@class,"absolute")][1]')
  const panel = textEl(page, 'On screen now').locator('xpath=ancestor::div[contains(@class,"bg-card")][1]')
  const buy = page.getByRole('button', { name: /buy now/i }).first()
  const entry = {
    pageH: 0,
    video: await boxOf(video),
    live: await boxOf(page.locator('main span', { hasText: /^LIVE$/ }).first()),
    title: await boxOf(page.locator('main h1').first()),
    ai: await cutout(ai, 'watch-ai'),
    panel: await cutout(panel, 'watch-panel'),
    buy: await cutout(buy, 'watch-buy'),
    available: await boxOf(textEl(page, 'Available').locator('xpath=..')),
    availableNumber: await boxOf(textEl(page, 'Available').locator('xpath=following-sibling::*[1]')),
  }
  entry.pageH = await full(page, 'watch')
  // The same room before the grade arrives.
  await ai.evaluate((el) => (el.style.visibility = 'hidden'))
  await page.screenshot({ path: `${OUT}/watch-noai-full.png`, fullPage: true })
  // The photo on its own, for the grading close-up.
  fs.copyFileSync(path.join(ROOT, 'stage/photos/leather-front.jpg'), `${OUT}/camera-front.jpg`)
  layout.watch = entry
  await page.context().close()
}

// 3. Supplier: presenting, and their orders --------------------------------
{
  console.log('supplier')
  const page = await context('northern@demo.vintai.invalid')
  await open(page, `/supplier/live-sessions/${STATE.sessionId}/present`, 2500)
  await showCamera(page)
  const sw = textEl(page, 'Switch presentation').locator('xpath=ancestor::div[contains(@class,"bg-card")][1]')
  const grade = page.getByRole('button', { name: /start ai grading/i }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]')
  layout.present = {
    switch: await cutout(sw, 'present-switch'),
    grading: await cutout(grade, 'present-grading'),
  }
  layout.present.pageH = await full(page, 'present')

  await open(page, '/supplier/orders', 800)
  const list = page.locator('main div.rounded-2xl', { has: page.locator('text=VNT-') }).last()
  const rows = list.locator(':scope > *')
  const entry = { list: await boxOf(list), rows: [] }
  const count = await rows.count()
  for (let i = 0; i < count; i++) entry.rows.push(await cutout(rows.nth(i), `order-${i}`))
  entry.pageH = await full(page, 'orders')
  layout.orders = entry
  await page.context().close()
}

fs.writeFileSync(LAYOUT, JSON.stringify(layout, null, 2))
console.log('wrote', path.relative(ROOT, LAYOUT))
await browser.close()
