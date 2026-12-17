// Copies the screenshots from demo/out/shots (made by `npm run capture`) into
// public/shots, where the video reads them. Very tall pages are cut to the top
// part the video can show, and every image is resized to 1.5x so frames
// render quickly and without glitches.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const here = path.dirname(fileURLToPath(import.meta.url))
const from = process.env.PROMO_SHOTS_DIR || path.join(here, '..', 'out', 'shots')
const to = path.join(here, 'public', 'shots')
const MAX_PAGE_H = 2400
const OUT_SCALE = 1.5

if (!fs.existsSync(path.join(from, 'shots.json'))) {
  console.error(`\n✖ No screenshots found in ${from}. Run \`npm run capture\` in demo/ first.\n`)
  process.exit(1)
}
fs.rmSync(to, { recursive: true, force: true })
fs.mkdirSync(to, { recursive: true })
const manifest = JSON.parse(fs.readFileSync(path.join(from, 'shots.json'), 'utf8'))
for (const shot of manifest.shots) {
  const src = path.join(from, shot.file)
  if (!fs.existsSync(src)) continue
  const meta = await sharp(src, { limitInputPixels: false }).metadata()
  const srcScale = meta.width / shot.page.w
  const pageH = Math.min(shot.page.h, MAX_PAGE_H)
  shot.file = shot.file.replace(/\.png$/, '.jpg')
  await sharp(src, { limitInputPixels: false })
    .extract({ left: 0, top: 0, width: meta.width, height: Math.min(meta.height, Math.round(pageH * srcScale)) })
    .resize({ width: Math.round(shot.page.w * OUT_SCALE) })
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toFile(path.join(to, shot.file))
  shot.page.h = pageH
  shot.boxes = Object.fromEntries(Object.entries(shot.boxes).filter(([, b]) => b.y + b.h <= pageH))
}
fs.writeFileSync(path.join(to, 'shots.json'), JSON.stringify(manifest, null, 2))
console.log(`Prepared ${manifest.shots.length} screenshots from ${from}`)
