// Shared by record.mjs and capture.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { PHOTOS_DIR } from './env.mjs'
import { CAMERA_SCENES } from '../data.mjs'

// ---------------------------------------------------------------------------
// Fake camera for the supplier: a canvas that shows photos from
// demo/photos/camera with a slow pan, published as the webcam. The app's real
// WHIP broadcast, frame capture and AI grading all run on it unchanged.
// ---------------------------------------------------------------------------
export const fakeCameraScript = () => {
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

export async function signIn(page, app, email, password) {
  await page.goto(`${app}/sign-in`)
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'), { timeout: 30000 })
}

export async function waitForVideoPlaying(page, timeout = 60000) {
  await page.waitForFunction(
    () => [...document.querySelectorAll('video')].some((v) => v.readyState >= 2 && v.currentTime > 0),
    null,
    { timeout }
  )
}

export async function fillStripeCard(page) {
  const frame = page.frameLocator('iframe[title*="Secure payment" i], iframe[name^="__privateStripeFrame"]').first()
  const number = frame.locator('[name="number"], #Field-numberInput, input[placeholder*="1234"]').first()
  await number.waitFor({ timeout: 30000 })
  await number.click()
  await number.pressSequentially('4242424242424242', { delay: 25 })
  await frame.locator('[name="expiry"], #Field-expiryInput').first().pressSequentially('1234', { delay: 25 })
  await frame.locator('[name="cvc"], #Field-cvcInput').first().pressSequentially('123', { delay: 25 })
  const postal = frame.locator('[name="postalCode"], #Field-postalCodeInput').first()
  const country = frame.locator('select[name="country"], #Field-countryInput').first()
  if (await country.isVisible().catch(() => false)) await country.selectOption('GB').catch(() => {})
  if (await postal.isVisible({ timeout: 1500 }).catch(() => false)) await postal.fill('E1 6RF')
}


// Serves demo/photos/camera from the app's own origin (so the canvas stays
// readable for frame capture) and installs the fake camera.
export async function installFakeCamera(context, app) {
  await context.grantPermissions(['camera', 'microphone'], { origin: app })
  await context.addInitScript(fakeCameraScript)
  await context.route(`${app}/__demo-cam/**`, async (route) => {
    let file = path.join(PHOTOS_DIR, 'camera', path.basename(new URL(route.request().url()).pathname))
    // Not a camera shot? Try a listing photo (photos/<key>.jpg). Still nothing?
    // Show the front shot instead of an empty title card.
    if (!fs.existsSync(file)) file = path.join(PHOTOS_DIR, path.basename(file))
    if (!fs.existsSync(file)) file = path.join(PHOTOS_DIR, 'camera', 'front.jpg')
    if (fs.existsSync(file)) await route.fulfill({ path: file, contentType: 'image/jpeg' })
    else await route.fulfill({ status: 404, body: '' })
  })
}

export async function showOnCamera(page, app, scene, label) {
  // scene: a CAMERA_SCENES name, or a listing key to show that listing's photo.
  const file = CAMERA_SCENES[scene] ?? `${scene}.jpg`
  await page
    .evaluate(([url, text]) => window.__demoCam?.show(url, text), [`${app}/__demo-cam/${file}`, label])
    .catch(() => {})
}
