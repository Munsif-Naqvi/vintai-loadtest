// Downloads free Unsplash photos for every demo listing and the camera shots
// into demo/photos. Run on your own computer (it needs normal internet):
//
//   node fetch-photos.mjs            only fills in missing photos
//   node fetch-photos.mjs --force    replaces them all
//
// Photos are under the Unsplash License (free to use, no attribution needed);
// credits are still written to photos/CREDITS.txt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'photos')
const force = process.argv.includes('--force')

const WANTED = {
  'carhartt-jackets': ['carhartt jacket', 'brown work jacket'],
  'levis-denim': ['levis jeans stack', 'folded jeans'],
  'nike-sweatshirts': ['vintage nike sweatshirt', 'sweatshirt flat lay'],
  'ralph-shirts': ['folded button down shirts', 'oxford shirt'],
  'mixed-fleece': ['fleece jacket', 'outdoor fleece'],
  'adidas-trackjackets': ['adidas track jacket', 'track jacket'],
  'tommy-tees': ['folded t-shirts stack', 'vintage t-shirt'],
  'mixed-shorts': ['denim shorts', 'shorts flat lay'],
  'wrangler-jackets': ['denim jacket', 'trucker jacket'],
  'knit-mix': ['wool sweaters stack', 'knitted jumper'],
  'carhartt-pants': ['work trousers', 'canvas pants'],
  'nike-windbreakers': ['windbreaker jacket', '90s windbreaker'],
  'sports-tees': ['football shirt vintage', 'sports jersey'],
  'unbranded-hoodies': ['hoodies rack', 'plain hoodie'],
  'ralph-knits': ['cable knit sweater', 'cable knit jumper'],
  'levis-jackets': ['levis denim jacket', 'denim jacket rack'],
  'mixed-outerwear': ['puffer jackets rack', 'winter coats rack'],
  'camera/bale': ['secondhand clothes pile', 'vintage clothing warehouse'],
  'camera/front': ['brown canvas jacket', 'work jacket hanging'],
  'camera/detail': ['canvas fabric texture', 'denim fabric close up'],
  'camera/back': ['jacket back view hanger', 'jacket on hanger'],
}

const credits = []

async function search(query) {
  const url = `https://unsplash.com/napi/search/photos?query=${encodeURIComponent(query)}&per_page=20&orientation=landscape`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`search "${query}": HTTP ${res.status}`)
  const data = await res.json()
  // Skip Unsplash+ (paid) photos, which aren't free to use.
  return (data.results || []).filter((p) => !p.premium && !p.plus && p.urls?.raw)
}

const used = new Set()
for (const [key, queries] of Object.entries(WANTED)) {
  const file = path.join(DIR, `${key}.jpg`)
  if (!force && fs.existsSync(file)) {
    console.log(`  skip ${key} (exists)`)
    continue
  }
  let photo = null
  for (const q of queries) {
    try {
      photo = (await search(q)).find((p) => !used.has(p.id))
    } catch (e) {
      console.log(`  ⚠ ${e.message}`)
    }
    if (photo) break
  }
  if (!photo) {
    console.log(`  ✖ nothing found for ${key}`)
    continue
  }
  used.add(photo.id)
  const img = await fetch(`${photo.urls.raw}&w=1600&q=80&fm=jpg&fit=max`)
  if (!img.ok) {
    console.log(`  ✖ download ${key}: HTTP ${img.status}`)
    continue
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(await img.arrayBuffer()))
  credits.push(`${key}.jpg: photo by ${photo.user?.name ?? 'unknown'} on Unsplash, https://unsplash.com/photos/${photo.id}`)
  console.log(`  ✓ ${key}`)
}

if (credits.length) fs.appendFileSync(path.join(DIR, 'CREDITS.txt'), credits.join('\n') + '\n')
console.log('Done. Have a look at demo/photos and swap any photo you don\'t like, then run `npm run seed`.')
