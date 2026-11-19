import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/bearer', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/supabase/bearer')>()
  return { getBearerContext: vi.fn(real.getBearerContext) }
})
vi.mock('@/features/orders/server/initiate-purchase-core', () => ({ initiatePurchaseCore: vi.fn() }))
// The resume core defaults to the REAL implementation (buyer filter,
// PaymentIntent checks); some tests override its result.
vi.mock('@/features/orders/server/get-resumable-payment', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/features/orders/server/get-resumable-payment')>()
  return { ...real, getResumablePayment: vi.fn(real.getResumablePayment) }
})
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))
vi.mock('@/features/live-sessions/queries/get-public-live-playback-info', () => ({ getPublicLivePlaybackInfo: vi.fn() }))
vi.mock('@/lib/api/mobile-route', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/api/mobile-route')>()
  return { ...real, createAnonClient: vi.fn(() => ({ marker: 'anon-client' })) }
})

import { getBearerContext } from '../../../lib/supabase/bearer'
import { initiatePurchaseCore } from '../server/initiate-purchase-core'
import { getResumablePayment } from '../server/get-resumable-payment'
import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getStripeClient } from '../../../lib/stripe/client'
import { getPublicLivePlaybackInfo } from '../../live-sessions/queries/get-public-live-playback-info'
import { createAnonClient } from '../../../lib/api/mobile-route'
import { POST as createOrder } from '../../../app/api/mobile/orders/route'
import { GET as resumePayment } from '../../../app/api/mobile/orders/[orderId]/payment/route'
import { GET as playback } from '../../../app/api/mobile/live-sessions/[sessionId]/playback/route'

const LISTING_ID = '33333333-3333-4333-8333-333333333333'
const ORDER_ID = '44444444-4444-4444-8444-444444444444'
const SESSION_ID = '11111111-1111-4111-8111-111111111111'
const SECRET = 'pi_1_secret_DO_NOT_LEAK'
const CTX = { supabase: { marker: 'bearer-client' }, user: { id: 'buyer-1' } }
const SHIPPING = {
  recipientName: 'Jane Reseller',
  phone: '+44 20 7946 0958',
  addressLine1: '10 Downing Street',
  addressLine2: null,
  city: 'London',
  state: null,
  postalCode: 'SW1A 2AA',
  country: 'GB',
}

const json = (method: string, body?: unknown, auth = 'Bearer token-1') =>
  new Request('http://x/api/mobile', {
    method,
    headers: { ...(auth ? { authorization: auth } : {}), 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
const orderParams = (orderId = ORDER_ID) => ({ params: Promise.resolve({ orderId }) })
const sessionParams = (sessionId = SESSION_ID) => ({ params: Promise.resolve({ sessionId }) })

function signedIn(ctx: unknown = CTX) {
  vi.mocked(getBearerContext).mockResolvedValueOnce({ ok: true, ctx } as never)
}

async function expectError(response: Response, status: number, code: string, message?: string) {
  expect(response.status).toBe(status)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  const body = await response.json()
  expect(body.error).toEqual({ code, message: message ?? expect.any(String) })
  return body
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('POST /api/mobile/orders (Buy Now)', () => {
  it('201 with orderId, clientSecret and addressRecognized; the core gets the Bearer context and the input', async () => {
    signedIn()
    vi.mocked(initiatePurchaseCore).mockResolvedValue({ success: true, clientSecret: SECRET, orderId: ORDER_ID, addressRecognized: true })

    const response = await createOrder(json('POST', { listingId: LISTING_ID, quantity: 2, shipping: SHIPPING, buyerId: 'someone-else' }))

    expect(response.status).toBe(201)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ orderId: ORDER_ID, clientSecret: SECRET, addressRecognized: true })
    expect(initiatePurchaseCore).toHaveBeenCalledWith(CTX, { listingId: LISTING_ID, quantity: 2, shipping: SHIPPING })
  })

  it('401 without a Bearer token, core not called', async () => {
    await expectError(await createOrder(json('POST', { listingId: LISTING_ID, quantity: 1, shipping: SHIPPING }, '')), 401, 'unauthenticated')
    expect(initiatePurchaseCore).not.toHaveBeenCalled()
  })

  it.each([
    ['not JSON', 'nope', 'Request body must be JSON.'],
    ['a JSON array', '[]', 'Request body must be a JSON object.'],
    ['a missing listingId', { quantity: 1, shipping: SHIPPING }, 'Invalid listingId.'],
    ['a non-UUID listingId', { listingId: 'abc', quantity: 1, shipping: SHIPPING }, 'Invalid listingId.'],
    ['a string quantity', { listingId: LISTING_ID, quantity: '2', shipping: SHIPPING }, 'Quantity must be a positive whole number.'],
    ['a missing shipping object', { listingId: LISTING_ID, quantity: 1 }, 'Invalid shipping information.'],
    ['a shipping string', { listingId: LISTING_ID, quantity: 1, shipping: 'London' }, 'Invalid shipping information.'],
  ])('400 for %s, core not called', async (_name, body, message) => {
    signedIn()

    await expectError(await createOrder(json('POST', body)), 400, 'invalid', message)
    expect(initiatePurchaseCore).not.toHaveBeenCalled()
  })

  it.each([
    ['Only resellers can make purchases.', 403, 'forbidden'],
    ['No business profile found for this account.', 403, 'forbidden'],
    ['Quantity must be a positive whole number.', 400, 'invalid'],
    ['Phone number is invalid for the selected country.', 400, 'invalid'],
    ['This listing is not available for purchase.', 409, 'conflict'],
    ['Not enough stock available for this quantity.', 409, 'conflict'],
    ['Could not start payment. Please try again.', 502, 'upstream'],
    ['Could not start your order. Please try again.', 500, 'internal'],
  ])('core failure "%s" → %i %s', async (message, status, code) => {
    signedIn()
    vi.mocked(initiatePurchaseCore).mockResolvedValue({ success: false, error: message })

    await expectError(await createOrder(json('POST', { listingId: LISTING_ID, quantity: 1, shipping: SHIPPING })), status, code, message)
  })
})

describe('GET /api/mobile/orders/:id/payment (checkout resume)', () => {
  it('401 without a Bearer token', async () => {
    await expectError(await resumePayment(json('GET', undefined, ''), orderParams()), 401, 'unauthenticated')
    expect(getResumablePayment).not.toHaveBeenCalled()
  })

  it('400 for a malformed order id', async () => {
    signedIn()

    await expectError(await resumePayment(json('GET'), orderParams('nope')), 400, 'invalid', 'Invalid orderId.')
    expect(getResumablePayment).not.toHaveBeenCalled()
  })

  it('resumable: 200 with exactly the allowlisted payment fields (no order summary)', async () => {
    signedIn()
    vi.mocked(getResumablePayment).mockResolvedValueOnce({
      ok: true,
      payment: { orderStatus: 'Pending', resumable: true, clientSecret: SECRET, amount: 25000, currency: 'gbp' },
      summary: { orderId: ORDER_ID, listingTitle: 'Denim Bale', quantity: 2, unitPrice: 125, totalPrice: 250 },
    })

    const response = await resumePayment(json('GET'), orderParams())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ orderStatus: 'Pending', resumable: true, clientSecret: SECRET, amount: 25000, currency: 'gbp' })
    expect(getResumablePayment).toHaveBeenCalledWith(CTX, ORDER_ID)
  })

  it('not resumable: no clientSecret key at all', async () => {
    signedIn()
    vi.mocked(getResumablePayment).mockResolvedValueOnce({
      ok: true,
      payment: { orderStatus: 'Paid', resumable: false, amount: 25000, currency: 'gbp' },
      summary: { orderId: ORDER_ID, listingTitle: 'x', quantity: 1, unitPrice: 1, totalPrice: 1 },
    })

    const body = await (await resumePayment(json('GET'), orderParams())).json()

    expect(body).toEqual({ orderStatus: 'Paid', resumable: false, amount: 25000, currency: 'gbp' })
    expect('clientSecret' in body).toBe(false)
  })

  it('not_found → 404; unavailable → 502; no secret in either', async () => {
    signedIn()
    vi.mocked(getResumablePayment).mockResolvedValueOnce({ ok: false, reason: 'not_found' })
    const notFound = await resumePayment(json('GET'), orderParams())
    await expectError(notFound, 404, 'not_found', 'This order does not exist.')

    signedIn()
    vi.mocked(getResumablePayment).mockResolvedValueOnce({ ok: false, reason: 'unavailable' })
    await expectError(await resumePayment(json('GET'), orderParams()), 502, 'upstream')
  })

  // Through the REAL core: the security property must hold at the route.
  describe('through the real buyer-only core', () => {
    const ORDER = {
      id: ORDER_ID,
      buyer_id: 'buyer-1',
      status: 'Pending',
      listing_id: LISTING_ID,
      quantity: 2,
      unit_price: 125,
      total_price: 250,
      listing_title: 'Denim Bale',
      stripe_payment_intent_id: 'pi_1',
    }

    // RLS shows the order to the buyer AND the listing's supplier.
    function clientAs(callerId: string) {
      const filters: Array<[string, unknown]> = []
      const query = {
        eq: (c: string, v: unknown) => (filters.push([c, v]), query),
        maybeSingle: async () => {
          const visible = callerId === 'buyer-1' || callerId === 'supplier-1'
          return { data: visible && filters.every(([c, v]) => (ORDER as Record<string, unknown>)[c] === v) ? ORDER : null, error: null }
        },
      }
      return { from: () => ({ select: () => query }) }
    }

    beforeEach(() => {
      vi.mocked(getProfileById).mockImplementation(async (_s, id) => ({ id, role: id === 'supplier-1' ? 'supplier' : 'reseller' }) as never)
      vi.mocked(getStripeClient).mockReturnValue({
        paymentIntents: {
          retrieve: vi.fn(async () => ({
            status: 'requires_payment_method',
            client_secret: SECRET,
            amount: 25000,
            currency: 'gbp',
            capture_method: 'manual',
            metadata: { buyerId: 'buyer-1', listingId: LISTING_ID },
          })),
        },
      } as never)
    })

    it('the buyer gets the client secret', async () => {
      signedIn({ supabase: clientAs('buyer-1'), user: { id: 'buyer-1' } })

      expect(await (await resumePayment(json('GET'), orderParams())).json()).toMatchObject({ resumable: true, clientSecret: SECRET })
    })

    it('a declined PaymentIntent on a still-Pending order: 200, resumable false, no clientSecret key (same rule as the web page)', async () => {
      vi.mocked(getStripeClient).mockReturnValue({
        paymentIntents: {
          retrieve: vi.fn(async () => ({
            status: 'requires_payment_method',
            client_secret: SECRET,
            amount: 25000,
            currency: 'gbp',
            capture_method: 'manual',
            metadata: { buyerId: 'buyer-1', listingId: LISTING_ID },
            latest_charge: 'ch_declined',
            last_payment_error: { type: 'card_error', code: 'card_declined' },
          })),
        },
      } as never)
      signedIn({ supabase: clientAs('buyer-1'), user: { id: 'buyer-1' } })

      const response = await resumePayment(json('GET'), orderParams())
      const text = await response.text()

      expect(response.status).toBe(200)
      expect(JSON.parse(text)).toEqual({ orderStatus: 'Pending', resumable: false, amount: 25000, currency: 'gbp' })
      expect(text).not.toContain(SECRET)
    })

    it('SECURITY: the listing’s supplier gets 404 and never the secret', async () => {
      signedIn({ supabase: clientAs('supplier-1'), user: { id: 'supplier-1' } })

      const response = await resumePayment(json('GET'), orderParams())
      const text = await response.text()

      expect(response.status).toBe(404)
      expect(text).not.toContain(SECRET)
    })

    it('another buyer gets 404', async () => {
      signedIn({ supabase: clientAs('buyer-2'), user: { id: 'buyer-2' } })

      expect((await resumePayment(json('GET'), orderParams())).status).toBe(404)
    })
  })
})

describe('GET /api/mobile/live-sessions/:id/playback (public)', () => {
  it('ready: 200 with the WHEP URL; public — no token needed, an anon client is used', async () => {
    vi.mocked(getPublicLivePlaybackInfo).mockResolvedValue({ status: 'ready', webRtcPlaybackUrl: 'https://customer-x/uid/webRTC/play' })

    const response = await playback(json('GET', undefined, ''), sessionParams())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ status: 'ready', webRtcPlaybackUrl: 'https://customer-x/uid/webRTC/play', roomUrl: null })
    expect(getPublicLivePlaybackInfo).toHaveBeenCalledWith({ marker: 'anon-client' }, SESSION_ID)
    expect(getBearerContext).not.toHaveBeenCalled()
  })

  it('ready, with live rooms on: also the session\'s room address (wss), never the publish secret', async () => {
    vi.stubEnv('LIVE_ROOMS_URL', 'https://rooms.example.workers.dev/')
    vi.stubEnv('LIVE_ROOMS_PUBLISH_SECRET', 'room-SECRET')
    vi.mocked(getPublicLivePlaybackInfo).mockResolvedValue({ status: 'ready', webRtcPlaybackUrl: 'u' })

    const response = await playback(json('GET', undefined, ''), sessionParams())
    const text = await response.text()
    vi.unstubAllEnvs()

    expect(JSON.parse(text)).toEqual({ status: 'ready', webRtcPlaybackUrl: 'u', roomUrl: `wss://rooms.example.workers.dev/rooms/${SESSION_ID}` })
    expect(text).not.toContain('SECRET')
  })

  it('a token, even an invalid one, is ignored (same access as a signed-out web viewer)', async () => {
    vi.mocked(getPublicLivePlaybackInfo).mockResolvedValue({ status: 'ready', webRtcPlaybackUrl: 'u' })

    expect((await playback(json('GET', undefined, 'Bearer garbage'), sessionParams())).status).toBe(200)
    expect(getBearerContext).not.toHaveBeenCalled()
    expect(createAnonClient).toHaveBeenCalled()
  })

  it.each([
    ['not_found', 404],
    ['ended', 409],
    ['no_stream_id', 409],
    ['cloudflare_error', 502],
  ] as const)('%s → %i with { status }', async (status, code) => {
    vi.mocked(getPublicLivePlaybackInfo).mockResolvedValue({ status })

    const response = await playback(json('GET'), sessionParams())

    expect(response.status).toBe(code)
    expect(await response.json()).toEqual({ status })
  })

  it('400 for a malformed session id', async () => {
    await expectError(await playback(json('GET'), sessionParams('nope')), 400, 'invalid', 'Invalid sessionId.')
    expect(getPublicLivePlaybackInfo).not.toHaveBeenCalled()
  })
})
