// Plays the partner demo: two browser windows side by side, supplier on the
// left and buyer on the right, with captions drawn on the page. Record the
// screen with any recorder while it runs.
//
//   node record.mjs                     1920x1080 screen
//   node record.mjs --screen 1440x900   other screen sizes (logical pixels)
//   node record.mjs --no-grading        skip the AI grading beat
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { chromium } from 'playwright'
import { loadEnv, hasFlag, flagValue, fail, OUT_DIR, PHOTOS_DIR } from './lib/env.mjs'
import { BUYER, SUPPLIERS, CAMERA_SCENES } from './data.mjs'

const env = loadEnv()
const APP = env.appUrl
const [SCREEN_W, SCREEN_H] = flagValue('screen', '1920x1080').split('x').map(Number)
const WITH_GRADING = !hasFlag('no-grading')
const HALF = Math.floor(SCREEN_W / 2)

const accountsFile = path.join(OUT_DIR, 'accounts.json')
if (!fs.existsSync(accountsFile)) fail('Run `npm run seed` first.')
const accounts = JSON.parse(fs.readFileSync(accountsFile, 'utf8'))
const heroSupplierKey = SUPPLIERS.find((s) => s.hero).key
const heroListing = SUPPLIERS.flatMap((s) => s.listings).find((l) => l.hero)
const supplierAccount = accounts.suppliers[heroSupplierKey]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`)

// ---------------------------------------------------------------------------
// In-page overlay: role badge, caption, full-screen title card, and a visible
// cursor that glides to wherever Playwright moves the mouse.
// State lives in localStorage so it survives page navigations.
// ---------------------------------------------------------------------------
const overlayScript = ({ role, accent }) => {
  const css = `
    #__demo-badge{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483646;padding:6px 12px;border-radius:999px;
      font:600 13px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#fff;background:${accent};
      box-shadow:0 4px 14px rgba(0,0,0,.25);pointer-events:none}
    #__demo-caption{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483646;max-width:88%;
      padding:14px 22px;border-radius:14px;background:rgba(17,17,17,.88);color:#fff;text-align:center;
      font:600 20px/1.35 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3);pointer-events:none;
      transition:opacity .35s ease, transform .35s ease}
    #__demo-caption.hidden{opacity:0;transform:translate(-50%,12px)}
    #__demo-card{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;
      justify-content:center;gap:14px;background:#111;color:#fff;text-align:center;padding:40px;pointer-events:none;
      font-family:system-ui,sans-serif;transition:opacity .5s ease}
    #__demo-card.hidden{opacity:0}
    #__demo-card h1{font-size:44px;margin:0;font-weight:700}
    #__demo-card p{font-size:20px;margin:0;opacity:.75;max-width:640px}
    #__demo-cursor{position:fixed;left:0;top:0;z-index:2147483647;width:22px;height:22px;margin:-3px 0 0 -3px;
      pointer-events:none;transition:transform .08s linear}
    #__demo-cursor svg{filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
    .__demo-ripple{position:fixed;z-index:2147483646;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;
      border:3px solid ${accent};pointer-events:none;animation:__demo-ripple .5s ease-out forwards}
    @keyframes __demo-ripple{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}`

  function render() {
    const root = document.body
    if (!root) return
    if (!document.getElementById('__demo-style')) {
      const style = document.createElement('style')
      style.id = '__demo-style'
      style.textContent = css
      document.head.appendChild(style)
      const badge = document.createElement('div')
      badge.id = '__demo-badge'
      badge.textContent = role
      root.appendChild(badge)
      const caption = document.createElement('div')
      caption.id = '__demo-caption'
      root.appendChild(caption)
      const card = document.createElement('div')
      card.id = '__demo-card'
      root.appendChild(card)
      const cursor = document.createElement('div')
      cursor.id = '__demo-cursor'
      cursor.innerHTML =
        '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.5-3.5 7z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
      root.appendChild(cursor)
      const pos = JSON.parse(localStorage.getItem('__demoCursor') || '[-40,-40]')
      cursor.style.transform = `translate(${pos[0]}px,${pos[1]}px)`
      document.addEventListener('mousemove', (e) => {
        cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`
        localStorage.setItem('__demoCursor', JSON.stringify([e.clientX, e.clientY]))
      }, true)
      document.addEventListener('mousedown', (e) => {
        const ripple = document.createElement('div')
        ripple.className = '__demo-ripple'
        ripple.style.left = `${e.clientX}px`
        ripple.style.top = `${e.clientY}px`
        document.body.appendChild(ripple)
        setTimeout(() => ripple.remove(), 600)
      }, true)
    }
    const caption = document.getElementById('__demo-caption')
    const text = localStorage.getItem('__demoCaption') || ''
    caption.textContent = text
    caption.classList.toggle('hidden', !text)
    const card = document.getElementById('__demo-card')
    const cardData = JSON.parse(localStorage.getItem('__demoCard') || 'null')
    card.classList.toggle('hidden', !cardData)
    if (cardData) card.innerHTML = `<h1>${cardData.title}</h1><p>${cardData.subtitle || ''}</p>`
  }
  window.__demoRender = render
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render)
  else render()
}

// ---------------------------------------------------------------------------
// Fake camera for the supplier: a canvas that shows photos from
// demo/photos/camera with a slow pan, published as the webcam. The app's real
// WHIP broadcast, frame capture and AI grading all run on it unchanged.
// ---------------------------------------------------------------------------
const fakeCameraScript = () => {
  const W = 1280
  const H = 720
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  let image = null
  let label = 'VintAI Studio'
  let since = performance.now()

  function draw() {
    const t = (performance.now() - since) / 1000
    ctx.fillStyle = '#1b1b1b'
    ctx.fillRect(0, 0, W, H)
    if (image && image.complete && image.naturalWidth) {
      const zoom = 1.04 + Math.min(t / 14, 1) * 0.1
      const scale = Math.max(W / image.naturalWidth, H / image.naturalHeight) * zoom
      const w = image.naturalWidth * scale
      const h = image.naturalHeight * scale
      const panX = Math.sin(t / 5) * (w - W) * 0.25
      ctx.drawImage(image, (W - w) / 2 + panX, (H - h) / 2, w, h)
    } else {
      const g = ctx.createLinearGradient(0, 0, W, H)
      g.addColorStop(0, '#3a2f25')
      g.addColorStop(1, '#14110e')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = '#fff'
      ctx.font = '600 54px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(label, W / 2, H / 2)
    }
  }
  // setInterval rather than rAF so the feed keeps running when the window is not focused.
  setInterval(draw, 1000 / 30)

  window.__demoCam = {
    show(url, text) {
      label = text || label
      since = performance.now()
      const img = new Image()
      img.onload = () => { image = img }
      img.onerror = () => { image = null }
      img.src = url
    },
  }

  const videoTrack = canvas.captureStream(30).getVideoTracks()[0]
  let audioTrack = null
  try {
    const ac = new AudioContext()
    const dest = ac.createMediaStreamDestination()
    const gain = ac.createGain()
    gain.gain.value = 0
    const osc = ac.createOscillator()
    osc.connect(gain).connect(dest)
    osc.start()
    audioTrack = dest.stream.getAudioTracks()[0]
  } catch {}

  const devices = [
    { deviceId: 'demo-camera', kind: 'videoinput', label: 'VintAI Studio Camera', groupId: 'demo' },
    { deviceId: 'demo-mic', kind: 'audioinput', label: 'VintAI Studio Mic', groupId: 'demo' },
  ].map((d) => ({ ...d, toJSON() { return d } }))

  navigator.mediaDevices.enumerateDevices = async () => devices
  navigator.mediaDevices.getUserMedia = async (constraints = {}) => {
    const tracks = []
    if (constraints.video) tracks.push(videoTrack.clone())
    if (constraints.audio && audioTrack) tracks.push(audioTrack.clone())
    return new MediaStream(tracks)
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function openWindow({ x, role, accent, camera }) {
  const browser = await chromium.launch({
    headless: false,
    args: [
      `--window-position=${x},0`,
      `--window-size=${HALF},${SCREEN_H}`,
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
    ],
  })
  const context = await browser.newContext({ viewport: null })
  await context.addInitScript(overlayScript, { role, accent })
  if (camera) {
    await context.grantPermissions(['camera', 'microphone'], { origin: APP })
    await context.addInitScript(fakeCameraScript)
    // Camera photos are served from the app's own origin so the canvas stays readable for frame capture.
    await context.route(`${APP}/__demo-cam/**`, async (route) => {
      const file = path.join(PHOTOS_DIR, 'camera', path.basename(new URL(route.request().url()).pathname))
      if (fs.existsSync(file)) await route.fulfill({ path: file, contentType: 'image/jpeg' })
      else await route.fulfill({ status: 404, body: '' })
    })
  }
  const page = await context.newPage()
  return { browser, context, page }
}

async function setCaption(page, text) {
  await page.evaluate((t) => {
    localStorage.setItem('__demoCaption', t)
    window.__demoRender?.()
  }, text).catch(() => {})
}

async function setCard(page, card) {
  await page.evaluate((c) => {
    if (c) localStorage.setItem('__demoCard', JSON.stringify(c))
    else localStorage.removeItem('__demoCard')
    window.__demoRender?.()
  }, card).catch(() => {})
}

async function camera(page, scene, label) {
  await page.evaluate(
    ([url, text]) => window.__demoCam?.show(url, text),
    [`${APP}/__demo-cam/${CAMERA_SCENES[scene]}`, label]
  ).catch(() => {})
}

// Glide the visible cursor to the element, then click it.
async function act(locator, { timeout = 20000 } = {}) {
  await locator.waitFor({ state: 'visible', timeout })
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  const page = locator.page()
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 25 })
    await sleep(200)
  }
  await locator.click()
  await sleep(300)
}

async function typeInto(locator, text) {
  await act(locator)
  await locator.fill('')
  await locator.pressSequentially(text, { delay: 35 })
}

async function smoothScroll(page, distance, ms = 1500) {
  const steps = 30
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, distance / steps)
    await sleep(ms / steps)
  }
}

async function signIn(page, email, password) {
  await page.goto(`${APP}/sign-in`)
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'), { timeout: 30000 })
}

async function waitForVideoPlaying(page, timeout = 60000) {
  await page.waitForFunction(
    () => [...document.querySelectorAll('video')].some((v) => v.readyState >= 2 && v.currentTime > 0),
    null,
    { timeout }
  )
}

async function fillStripeCard(page) {
  const frame = page.frameLocator('iframe[title*="Secure payment" i], iframe[name^="__privateStripeFrame"]').first()
  const number = frame.locator('[name="number"], #Field-numberInput, input[placeholder*="1234"]').first()
  await number.waitFor({ timeout: 30000 })
  await number.click()
  await number.pressSequentially('4242424242424242', { delay: 25 })
  await frame.locator('[name="expiry"], #Field-expiryInput').first().pressSequentially('1234', { delay: 25 })
  await frame.locator('[name="cvc"], #Field-cvcInput').first().pressSequentially('123', { delay: 25 })
  const postal = frame.locator('[name="postalCode"], #Field-postalCodeInput').first()
  if (await postal.isVisible().catch(() => false)) await postal.fill('E1 6RF')
}

// ---------------------------------------------------------------------------
// The show
// ---------------------------------------------------------------------------
const rl = readline.createInterface({ input: process.stdin, output: process.stdout })

log('Opening windows…')
const supplier = await openWindow({ x: 0, role: 'Supplier', accent: '#c2410c', camera: true })
const buyer = await openWindow({ x: HALF, role: 'Buyer', accent: '#1d4ed8', camera: false })
const S = supplier.page
const B = buyer.page

const titleCard = { title: 'VintAI', subtitle: 'Live wholesale for vintage clothing. Suppliers on the left, buyers on the right.' }

try {
  log('Signing in (off camera)…')
  await Promise.all([
    signIn(S, supplierAccount.email, supplierAccount.password),
    signIn(B, accounts.buyer.email, accounts.buyer.password),
  ])
  await Promise.all([S.goto(`${APP}/supplier/listings`), B.goto(`${APP}/`)])
  await Promise.all([setCard(S, titleCard), setCard(B, titleCard), setCaption(S, ''), setCaption(B, '')])

  await rl.question('\n▶ Start your screen recording now, then press Enter to begin the demo… ')
  await sleep(1500)

  // Beat 1: both sides of the marketplace ------------------------------------
  log('Beat 1: marketplace')
  await Promise.all([setCard(S, null), setCard(B, null)])
  await setCaption(S, 'Suppliers list graded bales with photos, price and stock')
  await setCaption(B, 'Buyers browse bales from verified UK suppliers')
  await sleep(1200)
  await Promise.all([smoothScroll(S, 500, 2500), smoothScroll(B, 700, 3000)])
  await sleep(1500)

  // Beat 2: supplier goes live, buyer joins ----------------------------------
  log('Beat 2: go live')
  await setCaption(S, 'Going live takes one click')
  await setCaption(B, 'Live sessions appear for buyers straight away')
  await S.goto(`${APP}/supplier/live-sessions`)
  await typeInto(S.locator('#go-live-title'), 'Carhartt & Levi\'s drop, live now')
  await act(S.getByRole('button', { name: 'Go Live Now' }))
  await S.getByText('Broadcast ingest details').waitFor({ timeout: 30000 })
  await S.goto(`${APP}/supplier/live-sessions`)
  await act(S.locator('a[href$="/present"]').first())
  await S.waitForURL(/\/supplier\/live-sessions\/[^/]+\/present/, { timeout: 30000 })
  const sessionId = S.url().match(/live-sessions\/([^/]+)\/present/)[1]
  await camera(S, 'bale', 'Northern Rag Co. Live')
  await act(S.getByRole('button', { name: /Start Broadcasting/i }), { timeout: 30000 })
  await S.getByText('Live, broadcasting').waitFor({ timeout: 60000 })
  await setCaption(S, 'The supplier\'s camera streams live to every buyer')

  await B.goto(`${APP}/live`)
  const card = B.locator(`a[href="/live/${sessionId}/watch"]`).first()
  if (await card.isVisible({ timeout: 6000 }).catch(() => false)) await act(card)
  else await B.goto(`${APP}/live/${sessionId}/watch`)
  await setCaption(B, 'Buyers join the stream in their browser')
  await waitForVideoPlaying(B).catch(() => log('  (video did not report playing yet, carrying on)'))
  await sleep(2500)

  // Beat 3: present a listing -------------------------------------------------
  log('Beat 3: present listing')
  await setCaption(S, 'Present any listing while you\'re live')
  const row = S.locator('li').filter({ hasText: heroListing.title }).first()
  await act(row.getByRole('button', { name: 'Present' }))
  await setCaption(B, 'The bale, price and grade appear for every viewer instantly')
  await B.getByText(heroListing.title).first().waitFor({ timeout: 30000 })
  await sleep(3000)

  // Beat 4: AI grading --------------------------------------------------------
  if (WITH_GRADING) {
    log('Beat 4: AI grading')
    await setCaption(S, 'AI grading: three photos straight from the live feed')
    await setCaption(B, 'Buyers watch the grade being checked')
    await camera(S, 'front', 'Full front')
    await act(S.getByRole('button', { name: 'Start AI grading' }))
    const capture = S.getByRole('button', { name: 'Capture' })
    await sleep(1500)
    await act(capture)
    await S.getByText(/Shot 2 of 3/).waitFor({ timeout: 30000 })
    await camera(S, 'detail', 'Close-up detail')
    await sleep(1500)
    await act(capture)
    await S.getByText(/Shot 3 of 3/).waitFor({ timeout: 30000 })
    await camera(S, 'back', 'Full back')
    await sleep(1500)
    await act(capture)
    await act(S.getByRole('button', { name: 'Start Analysis' }), { timeout: 30000 })
    await setCaption(S, 'The AI checks the bale against its declared grade')
    await S.getByRole('button', { name: 'Done' }).waitFor({ timeout: 120000 })
    await setCaption(S, 'The result is saved and shown to everyone watching')
    await setCaption(B, 'Buyers see the verified grade before they buy')
    await camera(S, 'bale', 'Northern Rag Co. Live')
    await sleep(4000)
    await act(S.getByRole('button', { name: 'Done' }))
  }

  // Beat 5: Buy Now -----------------------------------------------------------
  log('Beat 5: buy now')
  await setCaption(B, 'Fixed price, Buy Now. No bidding, no waiting')
  await setCaption(S, 'The supplier keeps presenting')
  await act(B.getByRole('button', { name: /Buy now/i }).filter({ visible: true }).first())
  await B.waitForURL(/\/checkout\//, { timeout: 30000 })
  await setCaption(B, 'Checkout: shipping details, then pay')
  const ship = BUYER.shipping
  await B.locator('#recipientName').fill(ship.recipientName)
  await B.locator('#country').selectOption(ship.country)
  await B.locator('#phone').fill(ship.phone)
  await B.locator('#addressLine1').fill(ship.addressLine1)
  await B.locator('#city').fill(ship.city)
  await B.locator('#postalCode').fill(ship.postalCode)
  await sleep(800)
  await act(B.getByRole('button', { name: 'Continue to Payment' }))
  await fillStripeCard(B)
  await sleep(600)
  await act(B.getByRole('button', { name: /Pay \/ Authorize/ }))
  await B.getByText(/Order confirmed|Payment could not be completed/).first().waitFor({ timeout: 90000 })
  await setCaption(B, 'Paid. Stock updates for everyone at once')
  await sleep(2500)

  // Beat 6: supplier fulfils --------------------------------------------------
  log('Beat 6: orders')
  await setCaption(S, 'The order lands with the supplier immediately')
  await S.goto(`${APP}/supplier/orders`)
  await sleep(2000)
  const ship1 = S.getByRole('button', { name: 'Mark as Shipped' }).first()
  await act(ship1)
  await act(S.getByRole('button', { name: 'Confirm' }))
  await S.getByText('Shipped').first().waitFor({ timeout: 30000 })
  await setCaption(S, 'Mark as shipped. The buyer is notified')
  await B.goto(`${APP}/reseller/orders`)
  await setCaption(B, 'Buyers track every order to their door')
  await sleep(4000)

  // End card ------------------------------------------------------------------
  const endCard = { title: 'VintAI', subtitle: 'Go live. Verify grades with AI. Sell with Buy Now.' }
  await Promise.all([setCaption(S, ''), setCaption(B, ''), setCard(S, endCard), setCard(B, endCard)])
  log('Done. Stop your screen recording.')
} catch (error) {
  log(`✖ Demo stopped: ${error.message.split('\n')[0]}`)
  log('  The windows stay open so you can see where it stopped.')
  fs.mkdirSync(OUT_DIR, { recursive: true })
  await S.screenshot({ path: path.join(OUT_DIR, 'failed-supplier.png') }).catch(() => {})
  await B.screenshot({ path: path.join(OUT_DIR, 'failed-buyer.png') }).catch(() => {})
}

await rl.question('\nPress Enter to close the windows… ')
rl.close()
await Promise.all([supplier.browser.close(), buyer.browser.close()])
