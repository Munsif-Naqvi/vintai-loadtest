// QA stills for the v6 cut: node scripts/stills-v6.mjs <frame> [frame...]
import { bundle } from '@remotion/bundler'
import { renderStill, selectComposition } from '@remotion/renderer'
import path from 'node:path'
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') })
const opts = { serveUrl, id: 'PromoV6', browserExecutable: '/opt/pw-browsers/chromium', chromiumOptions: { gl: 'swangle' } }
const composition = await selectComposition(opts)
for (const f of process.argv.slice(2)) {
  await renderStill({ ...opts, composition, frame: Number(f), output: `/tmp/v6/f${f}.jpg`, imageFormat: 'jpeg', scale: 0.5 })
  console.log('still', f)
}
