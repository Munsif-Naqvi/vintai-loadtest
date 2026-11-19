// HTTP helpers for driving the Next.js app the way a browser does.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { readJson, fail } from './env.mjs'

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const TIMEOUT_MS = Number(process.env.LOADTEST_HTTP_TIMEOUT_MS || 30_000)

// failIfContains: visible text of an error/empty state. Next.js streams
// pages, so a page whose data failed still answers HTTP 200.
export async function getPage(url, { cookie, failIfContains = [] } = {}) {
  const res = await fetch(url, {
    headers: { ...(cookie ? { cookie } : {}), accept: 'text/html' },
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const body = await res.text()
  if (res.status >= 400) throw new HttpError(res.status, `HTTP ${res.status}`)
  for (const marker of failIfContains) {
    if (body.includes(marker)) throw new Error(`page rendered: "${marker.replace(/&#x27;/g, "'")}"`)
  }
  return { status: res.status, body }
}

let actionIds = null

export function loadActionIds() {
  if (!actionIds) actionIds = readJson('actions.json')
  return actionIds
}

// Calls a Server Action the same way the browser does: POST to a page URL
// with the Next-Action header and the arguments as a JSON array. The reply
// is React Flight; for these actions the value is on the line "1:<json>".
export async function callAction(appUrl, pagePath, actionName, args, { cookie } = {}) {
  const id = loadActionIds()[actionName]
  if (!id) fail(`Server action "${actionName}" not in out/actions.json. Re-run scripts/extract-actions.mjs after building.`)
  const res = await fetch(appUrl + pagePath, {
    method: 'POST',
    headers: {
      'next-action': id,
      accept: 'text/x-component',
      'content-type': 'text/plain;charset=UTF-8',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await res.text()
  if (res.headers.get('x-nextjs-action-not-found') || (res.status === 404 && text.includes('Server action not found'))) {
    throw new HttpError(404, 'HTTP 404 action not found: app is not the build actions.json came from (npm run dev, or rebuilt). Run scripts/preflight.mjs')
  }
  if (res.status >= 400) throw new HttpError(res.status, `HTTP ${res.status}`)
  const line = text.split('\n').find((l) => l.startsWith('1:'))
  if (!line) throw new Error('unexpected action response')
  return JSON.parse(line.slice(2))
}

// A Server Action whose arguments include a FormData (form actions bound
// with useActionState, e.g. presentListing). The browser encodes those with
// React's encodeReply into a multipart body; this uses the same encoder,
// from the Next.js build this kit ships with, so the app receives exactly
// what a browser would send.
const require = createRequire(import.meta.url)
let encodeReply = null
export async function callFormAction(appUrl, pagePath, actionName, args, { cookie } = {}) {
  encodeReply ??= require('next/dist/compiled/react-server-dom-webpack/client.node').encodeReply
  const id = loadActionIds()[actionName]
  if (!id) fail(`Server action "${actionName}" not in out/actions.json. Re-run scripts/extract-actions.mjs after building.`)
  const body = await encodeReply(args)
  const res = await fetch(appUrl + pagePath, {
    method: 'POST',
    headers: { 'next-action': id, accept: 'text/x-component', ...(cookie ? { cookie } : {}) },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await res.text()
  if (res.headers.get('x-nextjs-action-not-found')) {
    throw new HttpError(404, 'HTTP 404 action not found: app is not the build actions.json came from. Run scripts/preflight.mjs')
  }
  if (res.status >= 400) throw new HttpError(res.status, `HTTP ${res.status}`)
  const line = text.split('\n').find((l) => l.startsWith('1:'))
  if (!line) throw new Error('unexpected action response')
  return JSON.parse(line.slice(2))
}

export function actionsManifestPath(repoRoot) {
  return path.join(repoRoot, '.next', 'server', 'server-reference-manifest.json')
}

export function readActionsFromBuild(repoRoot) {
  const file = actionsManifestPath(repoRoot)
  if (!fs.existsSync(file)) fail(`${file} not found. Run "npm run build" in the repo root first.`)
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  const ids = {}
  for (const [id, entry] of Object.entries(manifest.node || {})) {
    if (entry.exportedName) ids[entry.exportedName] = id
  }
  return ids
}
