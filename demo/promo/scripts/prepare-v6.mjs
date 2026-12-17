// Builds 2x page textures (<=4080px tall) and 2x cutouts for the v6 shotcraft cut.
// Usage: node scripts/prepare-v6.mjs <shots dir with PNGs + shots.json>
import sharp from 'sharp'
import fs from 'node:fs'
import path from 'node:path'

const SRC = process.argv[2]
const OUT = path.resolve('public/v6')
const MAX_CSS_H = 2040
fs.mkdirSync(`${OUT}/tex`, { recursive: true })
fs.mkdirSync(`${OUT}/cut`, { recursive: true })
const man = JSON.parse(fs.readFileSync(`${SRC}/shots.json`, 'utf8'))
const pages = {}
for (const s of man.shots) {
  const h = Math.min(s.page.h, MAX_CSS_H)
  pages[s.id] = { h, boxes: s.boxes }
  await sharp(`${SRC}/${s.file}`).extract({ left: 0, top: 0, width: 3840, height: h * 2 })
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toFile(`${OUT}/tex/${s.id}.jpg`)
}
const file = (id) => `${SRC}/${man.shots.find((s) => s.id === id).file}`
const CUTS = {
  item: ['12-buyer-item', 1152, 146, 360, 414],
  video: ['12-buyer-item', 408, 145, 720, 480],
  grade: ['15-supplier-grading-result', 1158, 183, 356, 204],
  buy: ['12-buyer-item', 1295, 390, 212, 64],
  live: ['09-buyer-live-now', 408, 223, 357, 280],
  order: ['22-buyer-orders', 409, 347, 1102, 83],
  photo: ['04-buyer-listing', 408, 149, 524, 524],
  confirmed: ['19-buyer-confirmed', 704, 287, 512, 134],
}
const cols = [408, 690, 970, 1250], rows = [352, 825, 1275, 1747]
rows.forEach((y, r) => cols.forEach((x, c) => { CUTS[`card${r * 4 + c}`] = ['02-buyer-listings', x, y, 262, 440] }))
const cuts = {}
for (const [name, [id, x, y, w, h]] of Object.entries(CUTS)) {
  await sharp(file(id)).extract({ left: x * 2, top: y * 2, width: w * 2, height: h * 2 })
    .png().toFile(`${OUT}/cut/${name}.png`)
  cuts[name] = { w, h }
}
fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ pages, cuts }, null, 1))
console.log('ok', Object.keys(pages).length, 'pages', Object.keys(cuts).length, 'cuts')
