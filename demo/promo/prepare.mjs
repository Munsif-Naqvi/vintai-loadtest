// Copies the screenshots from demo/out/shots (made by `npm run capture`) into
// public/shots, where the video reads them.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const from = process.env.PROMO_SHOTS_DIR || path.join(here, '..', 'out', 'shots')
const to = path.join(here, 'public', 'shots')

if (!fs.existsSync(path.join(from, 'shots.json'))) {
  console.error(`\n✖ No screenshots found in ${from}. Run \`npm run capture\` in demo/ first.\n`)
  process.exit(1)
}
fs.rmSync(to, { recursive: true, force: true })
fs.cpSync(from, to, { recursive: true })
const { shots } = JSON.parse(fs.readFileSync(path.join(to, 'shots.json'), 'utf8'))
console.log(`Using ${shots.length} screenshots from ${path.relative(process.cwd(), from)}`)
