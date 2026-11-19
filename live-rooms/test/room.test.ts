import { env, SELF, evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { describe, it, expect } from 'vitest'
import { originAllowed } from '../src/index'
import {
  CLOSE_ROOM_FULL,
  CLOSE_SESSION_ENDED,
  CLOSE_VIEWERS_ONLY_LISTEN,
  type RoomEvent,
  type RoomMessage,
} from '../src/protocol'
import type { LiveRoom } from '../src/room'

const BASE = 'https://rooms.test'
const SECRET = 'test-secret'

const newSession = () => crypto.randomUUID()
const stubFor = (sessionId: string) => env.LIVE_ROOM.get(env.LIVE_ROOM.idFromName(sessionId))
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(check: () => boolean, what: string, timeoutMs = 2000): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${what}`)
    await sleep(10)
  }
}

interface Viewer {
  ws: WebSocket
  messages: RoomMessage[]
  raw: string[]
  closed: Promise<number>
  closeCode: () => number | null
}

async function connect(sessionId: string, query = '', headers: Record<string, string> = {}): Promise<Viewer> {
  const response = await SELF.fetch(`${BASE}/rooms/${sessionId}${query}`, { headers: { Upgrade: 'websocket', ...headers } })
  expect(response.status).toBe(101)
  const ws = response.webSocket!
  const messages: RoomMessage[] = []
  const raw: string[] = []
  let code: number | null = null
  const closed = new Promise<number>((resolve) =>
    ws.addEventListener('close', (event) => {
      code = event.code
      resolve(event.code)
    })
  )
  ws.addEventListener('message', (event) => {
    const text = event.data as string
    raw.push(text)
    if (text.startsWith('{')) messages.push(JSON.parse(text))
  })
  ws.accept()
  await until(() => messages.length > 0 || code !== null, 'the first message')
  return { ws, messages, raw, closed, closeCode: () => code }
}

function publish(sessionId: string, event: unknown, secret = SECRET) {
  return SELF.fetch(`${BASE}/rooms/${sessionId}/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    body: typeof event === 'string' ? event : JSON.stringify(event),
  })
}

const at = (seconds: number) => new Date(Date.UTC(2026, 10, 18, 12, 0, seconds)).toISOString()
const item = (id: string) => ({ presentationId: `p-${id}`, listing: { id, title: `Listing ${id}`, price: 120 } })
const last = (viewer: Viewer) => viewer.messages.at(-1)!

describe('Worker routing and access', () => {
  it('health check', async () => {
    const response = await SELF.fetch(`${BASE}/`)
    expect(response.status).toBe(200)
  })

  it('only UUID session ids reach a room', async () => {
    expect((await SELF.fetch(`${BASE}/rooms/not-a-session`, { headers: { Upgrade: 'websocket' } })).status).toBe(404)
    expect((await SELF.fetch(`${BASE}/rooms/../etc`)).status).toBe(404)
  })

  it('the viewer route only accepts WebSocket upgrades', async () => {
    expect((await SELF.fetch(`${BASE}/rooms/${newSession()}`)).status).toBe(426)
  })

  it('publishing needs the shared secret: missing or wrong is 401', async () => {
    const sessionId = newSession()
    const event = { type: 'upcoming', at: at(0), upcoming: [] }
    expect((await publish(sessionId, event, '')).status).toBe(401)
    expect((await publish(sessionId, event, 'wrong-secret')).status).toBe(401)
    expect((await publish(sessionId, event, `${SECRET}x`)).status).toBe(401)
    // Same length as the real secret, one character different.
    expect((await publish(sessionId, event, 'test-secreX')).status).toBe(401)
    expect((await publish(sessionId, event)).status).toBe(200)
  })

  it('the viewer count is for the app only', async () => {
    const sessionId = newSession()
    expect((await SELF.fetch(`${BASE}/rooms/${sessionId}/count`)).status).toBe(401)
    const response = await SELF.fetch(`${BASE}/rooms/${sessionId}/count`, { headers: { Authorization: `Bearer ${SECRET}` } })
    expect(await response.json()).toEqual({ viewerCount: 0, ended: false })
  })

  it('malformed events are refused: bad JSON, unknown type, bad timestamp, too large', async () => {
    const sessionId = newSession()
    expect((await publish(sessionId, '{not json')).status).toBe(400)
    expect((await publish(sessionId, { type: 'shout', at: at(0) })).status).toBe(400)
    expect((await publish(sessionId, { type: 'upcoming', at: 'yesterday', upcoming: [] })).status).toBe(400)
    expect((await publish(sessionId, { type: 'upcoming', at: at(0), upcoming: 'x' })).status).toBe(400)
    const huge = { type: 'upcoming', at: at(0), upcoming: ['x'.repeat(70 * 1024)] }
    expect((await publish(sessionId, huge)).status).toBe(413)
  })

  it('origin allow-list: empty allows all; a listed origin passes; others fail; no Origin (mobile) passes', () => {
    expect(originAllowed('https://evil.example', '')).toBe(true)
    expect(originAllowed('https://vintai.com', 'https://vintai.com, https://www.vintai.com')).toBe(true)
    expect(originAllowed('https://evil.example', 'https://vintai.com')).toBe(false)
    expect(originAllowed(null, 'https://vintai.com')).toBe(true)
  })
})

describe('the loudspeaker: one event in, every viewer gets it', () => {
  it('a new viewer gets the current state at once, counted', async () => {
    const viewer = await connect(newSession())
    expect(viewer.messages[0]).toEqual({
      type: 'snapshot',
      protocol: 1,
      version: 0,
      state: { presentation: null, upcoming: [], grading: null, ended: false },
      viewerCount: 1,
    })
  })

  it('one publish reaches every viewer and observer with the whole state', async () => {
    const sessionId = newSession()
    const viewers = [await connect(sessionId), await connect(sessionId)]
    const observer = await connect(sessionId, '?observer=1')

    const response = await publish(sessionId, {
      type: 'presentation',
      at: at(10),
      presentation: item('a'),
      upcoming: [{ id: 'b' }, { id: 'c' }],
    })
    expect(await response.json()).toEqual({ ok: true, version: 1, viewerCount: 2, applied: true })

    for (const v of [...viewers, observer]) {
      await until(() => v.messages.length === 2, 'the update')
      expect(last(v)).toEqual({
        type: 'update',
        version: 1,
        state: { presentation: item('a'), upcoming: [{ id: 'b' }, { id: 'c' }], grading: null, ended: false },
        viewerCount: 2,
      })
    }
  })

  it('a viewer joining later gets the latest state from the room, not the database', async () => {
    const sessionId = newSession()
    await publish(sessionId, { type: 'presentation', at: at(10), presentation: item('a') })
    await publish(sessionId, { type: 'grading', at: at(20), grading: { status: 'result', grade: 'A' } })

    const late = await connect(sessionId)

    expect(late.messages[0]).toMatchObject({
      type: 'snapshot',
      version: 2,
      state: { presentation: item('a'), grading: { status: 'result', grade: 'A' } },
    })
  })

  it('observers (the supplier\'s own screen) are never counted', async () => {
    const sessionId = newSession()
    await connect(sessionId, '?observer=1')
    const viewer = await connect(sessionId)
    expect(viewer.messages[0]).toMatchObject({ viewerCount: 1 })
  })
})

describe('order and freshness', () => {
  it('an older event arriving late is ignored: the screen never goes backwards', async () => {
    const sessionId = newSession()
    const viewer = await connect(sessionId)
    await publish(sessionId, { type: 'presentation', at: at(20), presentation: item('new') })

    const stale = await publish(sessionId, { type: 'presentation', at: at(10), presentation: item('old') })

    expect(await stale.json()).toMatchObject({ applied: false, version: 1 })
    await sleep(50)
    expect(viewer.messages).toHaveLength(2)
    expect(last(viewer)).toMatchObject({ state: { presentation: item('new') } })
  })

  it('a new item clears the previous item\'s grading; a grading for the new item applies', async () => {
    const sessionId = newSession()
    await publish(sessionId, { type: 'presentation', at: at(10), presentation: item('a') })
    await publish(sessionId, { type: 'grading', at: at(15), grading: { status: 'result', grade: 'B' } })
    await publish(sessionId, { type: 'presentation', at: at(30), presentation: item('b') })

    const lateOldGrading = await publish(sessionId, { type: 'grading', at: at(16), grading: { status: 'result', grade: 'C' } })
    expect(await lateOldGrading.json()).toMatchObject({ applied: false })

    await publish(sessionId, { type: 'grading', at: at(35), grading: { status: 'started' } })
    const viewer = await connect(sessionId)
    expect(viewer.messages[0]).toMatchObject({ state: { presentation: item('b'), grading: { status: 'started' } } })
  })

  it('the upcoming list updates on its own', async () => {
    const sessionId = newSession()
    await publish(sessionId, { type: 'upcoming', at: at(5), upcoming: [{ id: 'x' }] })
    const viewer = await connect(sessionId)
    expect(viewer.messages[0]).toMatchObject({ state: { upcoming: [{ id: 'x' }] } })
  })

  it('the state survives the room being evicted from memory', async () => {
    const sessionId = newSession()
    await publish(sessionId, { type: 'presentation', at: at(10), presentation: item('kept') })

    await evictDurableObject(stubFor(sessionId))

    const viewer = await connect(sessionId)
    expect(viewer.messages[0]).toMatchObject({ version: 1, state: { presentation: item('kept') } })
  })
})

describe('viewer count: with events, otherwise at most once a minute and only when changed', () => {
  it('a join arms one alarm; the alarm sends the count once; no change, no message', async () => {
    const sessionId = newSession()
    const stub = stubFor(sessionId)
    const first = await connect(sessionId)
    await connect(sessionId)

    expect(await runDurableObjectAlarm(stub)).toBe(true)
    await until(() => first.messages.some((m) => m.type === 'count'), 'the count')
    expect(first.messages.filter((m) => m.type === 'count')).toEqual([{ type: 'count', viewerCount: 2 }])

    // Nothing changed since: no alarm armed, nothing sent.
    expect(await runDurableObjectAlarm(stub)).toBe(false)
    await sleep(50)
    expect(first.messages.filter((m) => m.type === 'count')).toHaveLength(1)
  })

  it('a count already sent with an event is not sent again by the alarm', async () => {
    const sessionId = newSession()
    const stub = stubFor(sessionId)
    const viewer = await connect(sessionId)
    await publish(sessionId, { type: 'upcoming', at: at(1), upcoming: [] })

    await runDurableObjectAlarm(stub)
    await sleep(50)

    expect(viewer.messages.map((m) => m.type)).toEqual(['snapshot', 'update'])
  })

  it('a viewer leaving lowers the count', async () => {
    const sessionId = newSession()
    const stub = stubFor(sessionId)
    const staying = await connect(sessionId)
    const leaving = await connect(sessionId)
    await runDurableObjectAlarm(stub)
    await until(() => staying.messages.some((m) => m.type === 'count'), 'the first count')

    leaving.ws.close(1000, 'bye')
    await sleep(50)
    await runDurableObjectAlarm(stub)

    await until(() => staying.messages.filter((m) => m.type === 'count').length === 2, 'the lower count')
    expect(last(staying)).toEqual({ type: 'count', viewerCount: 1 })
  })
})

describe('session end', () => {
  it('viewers get the final state, then are disconnected with "session ended"', async () => {
    const sessionId = newSession()
    const viewer = await connect(sessionId)

    await publish(sessionId, { type: 'session_ended', at: at(60) })

    await until(() => viewer.messages.length === 2, 'the final update')
    expect(last(viewer)).toMatchObject({ type: 'update', state: { ended: true } })
    expect(await viewer.closed).toBe(CLOSE_SESSION_ENDED)
  })

  it('after the end, a new viewer is told so and disconnected; later events change nothing', async () => {
    const sessionId = newSession()
    await publish(sessionId, { type: 'session_ended', at: at(60) })

    const late = await connect(sessionId)
    expect(late.messages[0]).toMatchObject({ type: 'snapshot', state: { ended: true } })
    expect(await late.closed).toBe(CLOSE_SESSION_ENDED)

    const after = await publish(sessionId, { type: 'presentation', at: at(70), presentation: item('z') })
    expect(await after.json()).toMatchObject({ applied: false })
  })

  it('an ended room deletes its storage after the retention period', async () => {
    const sessionId = newSession()
    const stub = stubFor(sessionId)
    await publish(sessionId, { type: 'session_ended', at: at(60) })

    // Pretend the retention period has passed.
    await runInDurableObject(stub, async (_room: LiveRoom, state) => {
      const stored = (await state.storage.get<{ deleteAfter: number }>('room'))!
      await state.storage.put('room', { ...stored, deleteAfter: Date.now() - 1 })
    })
    await evictDurableObject(stub)
    await runDurableObjectAlarm(stub)

    const keys = await runInDurableObject(stub, async (_room: LiveRoom, state) => [...(await state.storage.list()).keys()])
    expect(keys).toEqual([])
  })
})

describe('viewers only listen', () => {
  it('"ping" is answered "pong" (keep-alive)', async () => {
    const viewer = await connect(newSession())
    viewer.ws.send('ping')
    await until(() => viewer.raw.includes('pong'), 'pong')
  })

  it('anything else closes the connection', async () => {
    const viewer = await connect(newSession())
    viewer.ws.send(JSON.stringify({ type: 'presentation', presentation: 'forged' } satisfies Partial<RoomEvent>))
    expect(await viewer.closed).toBe(CLOSE_VIEWERS_ONLY_LISTEN)
  })
})

describe('room capacity', () => {
  it('past the cap a viewer is turned away (video still plays); observers still get in', async () => {
    const sessionId = newSession()
    for (let i = 0; i < 3; i++) await connect(sessionId)

    const fourth = await connect(sessionId)
    expect(await fourth.closed).toBe(CLOSE_ROOM_FULL)

    const observer = await connect(sessionId, '?observer=1')
    expect(observer.messages[0]).toMatchObject({ type: 'snapshot', viewerCount: 3 })
  })
})

describe('many counts at once (discovery cards)', () => {
  const counts = (body: unknown, secret = SECRET) =>
    SELF.fetch(`${BASE}/counts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })

  it('returns each room\'s viewer count in one request; empty rooms are 0', async () => {
    const busy = newSession()
    const empty = newSession()
    await connect(busy)
    await connect(busy)

    const response = await counts({ sessionIds: [busy, empty, busy] })

    expect(await response.json()).toEqual({ counts: { [busy]: 2, [empty]: 0 } })
  })

  it('app only, UUIDs only, at most 100', async () => {
    expect((await counts({ sessionIds: [newSession()] }, 'wrong-secret')).status).toBe(401)
    expect((await counts({ sessionIds: ['nope'] })).status).toBe(400)
    expect((await counts({ sessionIds: Array.from({ length: 101 }, newSession) })).status).toBe(400)
    expect((await counts({})).status).toBe(400)
  })
})

