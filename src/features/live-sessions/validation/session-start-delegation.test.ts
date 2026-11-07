import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/live-sessions/server/go-live-now-core', async (importOriginal) => ({
  // parseGoLiveTitle stays real: it is the title rule the action applies first.
  parseGoLiveTitle: (await importOriginal<typeof import('../server/go-live-now-core')>()).parseGoLiveTitle,
  goLiveNowCore: vi.fn(),
}))
vi.mock('@/features/live-sessions/server/start-live-session-core', () => ({ startLiveSessionCore: vi.fn() }))
vi.mock('@/features/live-sessions/server/broadcast-connection-core', () => ({ getBroadcastConnectionCore: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '../../../lib/supabase/server'
import { goLiveNowCore } from '../server/go-live-now-core'
import { startLiveSessionCore } from '../server/start-live-session-core'
import { getBroadcastConnectionCore } from '../server/broadcast-connection-core'
import { goLiveNow } from '../actions/go-live-now'
import { startLiveSession } from '../actions/start-live-session'
import { getBroadcastConnectionInfo } from '../queries/get-broadcast-connection-info'

// The three web entry points keep cookie auth, their signatures, their
// result shapes and cache revalidation, and delegate to the shared cores.
// Behaviour through the real cores is covered by go-live-now.test.ts,
// live-sessions-cloudflare.test.ts and get-broadcast-connection-info.test.ts.

const INGEST = { rtmpsUrl: 'a', rtmpsStreamKey: 'b', rtmpUrl: 'c', rtmpStreamKey: 'd', webRtcPublishUrl: 'e' }

function signedIn(user: object | null = { id: 'supplier-1' }) {
  const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) } }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

const form = (title?: string) => {
  const fd = new FormData()
  if (title !== undefined) fd.set('title', title)
  return fd
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(revalidatePath).mockReset()
  vi.mocked(goLiveNowCore).mockReset()
  vi.mocked(startLiveSessionCore).mockReset()
  vi.mocked(getBroadcastConnectionCore).mockReset()
})

describe('goLiveNow → goLiveNowCore', () => {
  it('passes the cookie client, the user and the raw title; the web result keeps its shape (no sessionId)', async () => {
    const supabase = signedIn()
    vi.mocked(goLiveNowCore).mockResolvedValue({ success: true, sessionId: 'session-new', ingest: INGEST })

    const result = await goLiveNow(null, form('Friday Drop'))

    expect(goLiveNowCore).toHaveBeenCalledWith({ supabase, user: { id: 'supplier-1' } }, { title: 'Friday Drop' })
    expect(result).toEqual({ success: true, ingest: INGEST })
    expect(revalidatePath).toHaveBeenCalledWith('/supplier/live-sessions')
  })

  it('core failure: returned unchanged, no revalidation', async () => {
    signedIn()
    vi.mocked(goLiveNowCore).mockResolvedValue({ success: false, error: 'Only suppliers can go live.' })

    expect(await goLiveNow(null, form('Drop'))).toEqual({ success: false, error: 'Only suppliers can go live.' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('invalid title is still reported before the sign-in check, as before', async () => {
    const result = await goLiveNow(null, form('   '))

    expect(result).toEqual({ success: false, error: 'Title is required.' })
    expect(createClient).not.toHaveBeenCalled()
    expect(goLiveNowCore).not.toHaveBeenCalled()
  })

  it('signed out with a valid title: the existing error, core never called', async () => {
    signedIn(null)

    expect(await goLiveNow(null, form('Drop'))).toEqual({ success: false, error: 'You must be signed in to go live.' })
    expect(goLiveNowCore).not.toHaveBeenCalled()
  })
})

describe('startLiveSession → startLiveSessionCore', () => {
  it('passes the cookie client, the user and the session id; the web result keeps its shape', async () => {
    const supabase = signedIn()
    vi.mocked(startLiveSessionCore).mockResolvedValue({ success: true, sessionId: 's1', ingest: INGEST })

    const result = await startLiveSession('s1', null, new FormData())

    expect(startLiveSessionCore).toHaveBeenCalledWith({ supabase, user: { id: 'supplier-1' } }, 's1')
    expect(result).toEqual({ success: true, ingest: INGEST })
    expect(revalidatePath).toHaveBeenCalledWith('/supplier/live-sessions')
  })

  it('core failure: returned unchanged, no revalidation', async () => {
    signedIn()
    const failure = { success: false as const, error: 'This live session is outside its 12-hour start window.' }
    vi.mocked(startLiveSessionCore).mockResolvedValue(failure)

    expect(await startLiveSession('s1', null, new FormData())).toBe(failure)
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('signed out: the existing error, core never called', async () => {
    signedIn(null)

    expect(await startLiveSession('s1', null, new FormData())).toEqual({
      success: false,
      error: 'You must be signed in to start a live session.',
    })
    expect(startLiveSessionCore).not.toHaveBeenCalled()
  })
})

describe('getBroadcastConnectionInfo → getBroadcastConnectionCore', () => {
  it('passes the cookie client, the user and the session id; returns the core result unchanged', async () => {
    const supabase = signedIn()
    const coreResult = { success: true as const, webRtcPublishUrl: 'https://whip' }
    vi.mocked(getBroadcastConnectionCore).mockResolvedValue(coreResult)

    const result = await getBroadcastConnectionInfo('s1')

    expect(getBroadcastConnectionCore).toHaveBeenCalledWith({ supabase, user: { id: 'supplier-1' } }, 's1')
    expect(result).toBe(coreResult)
  })

  it('signed out: the existing error, core never called', async () => {
    signedIn(null)

    expect(await getBroadcastConnectionInfo('s1')).toEqual({ success: false, error: 'You must be signed in to broadcast.' })
    expect(getBroadcastConnectionCore).not.toHaveBeenCalled()
  })
})
