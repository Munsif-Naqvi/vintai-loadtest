import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getStripeClient } from '../../../lib/stripe/client'
import { getResumablePayment } from '../server/get-resumable-payment'

const SECRET = 'pi_1_secret_DO_NOT_LEAK'
const RESELLER = { id: 'buyer-1', role: 'reseller' }

const ORDER = {
  id: 'order-1',
  buyer_id: 'buyer-1',
  supplier_id: 'supplier-1', // via the listing; not a column, used by the fake RLS below
  status: 'Pending',
  listing_id: 'listing-1',
  quantity: 2,
  unit_price: 125,
  total_price: 250,
  listing_title: 'Denim Bale',
  stripe_payment_intent_id: 'pi_1',
}

const PI = {
  id: 'pi_1',
  status: 'requires_payment_method',
  client_secret: SECRET,
  amount: 25000,
  currency: 'gbp',
  capture_method: 'manual',
  metadata: { buyerId: 'buyer-1', listingId: 'listing-1', quantity: '2' },
}

// orders as PostgREST + RLS serve them to the caller: BOTH the buyer and
// the listing's supplier pass RLS (orders_select_buyer and
// orders_select_supplier), then the query's .eq filters apply.
function clientFor(callerId: string, order: typeof ORDER | null = ORDER, failWith?: object) {
  const filters: Array<[string, unknown]> = []
  const query = {
    eq: vi.fn((col: string, val: unknown) => (filters.push([col, val]), query)),
    maybeSingle: vi.fn(async () => {
      if (failWith) return { data: null, error: failWith }
      const visible = order && (order.buyer_id === callerId || order.supplier_id === callerId) ? order : null
      const row = visible && filters.every(([c, v]) => (visible as Record<string, unknown>)[c] === v) ? visible : null
      return { data: row, error: null }
    }),
  }
  return { from: vi.fn(() => ({ select: vi.fn(() => query) })), query }
}

function stripeWith(pi: Record<string, unknown> | Error) {
  const retrieve = vi.fn(async () => {
    if (pi instanceof Error) throw pi
    return pi
  })
  vi.mocked(getStripeClient).mockReturnValue({ paymentIntents: { retrieve } } as never)
  return retrieve
}

const resume = (client: unknown, userId = 'buyer-1') =>
  getResumablePayment({ supabase: client as never, user: { id: userId } }, 'order-1')

const SUMMARY = { orderId: 'order-1', listingTitle: 'Denim Bale', quantity: 2, unitPrice: 125, totalPrice: 250 }

let logs: unknown[][] = []

beforeEach(() => {
  vi.mocked(getProfileById).mockReset().mockResolvedValue(RESELLER as never)
  vi.mocked(getStripeClient).mockReset()
  logs = []
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void logs.push(args))
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void logs.push(args))
  vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => void logs.push(args))
})

const expectSecretNeverLogged = () => expect(JSON.stringify(logs)).not.toContain(SECRET)

describe('getResumablePayment: buyer-only access', () => {
  it('buyer resuming a valid Pending order: client secret plus the allowlisted fields', async () => {
    stripeWith(PI)

    const result = await resume(clientFor('buyer-1'))

    expect(result).toEqual({
      ok: true,
      payment: { orderStatus: 'Pending', resumable: true, clientSecret: SECRET, amount: 25000, currency: 'gbp' },
      summary: SUMMARY,
    })
    expect(result.ok && Object.keys(result.payment).sort()).toEqual(['amount', 'clientSecret', 'currency', 'orderStatus', 'resumable'])
  })

  it('loads the order with an explicit buyer filter, not RLS alone', async () => {
    stripeWith(PI)
    const client = clientFor('buyer-1')

    await resume(client)

    expect(client.query.eq).toHaveBeenCalledWith('id', 'order-1')
    expect(client.query.eq).toHaveBeenCalledWith('buyer_id', 'buyer-1')
  })

  it('missing order: not_found', async () => {
    const retrieve = stripeWith(PI)

    expect(await resume(clientFor('buyer-1', null))).toEqual({ ok: false, reason: 'not_found' })
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('another buyer’s order: not_found', async () => {
    const retrieve = stripeWith(PI)

    expect(await resume(clientFor('buyer-2'), 'buyer-2')).toEqual({ ok: false, reason: 'not_found' })
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('the listing’s supplier (whom RLS lets read the order): not_found, never a secret', async () => {
    vi.mocked(getProfileById).mockResolvedValue({ id: 'supplier-1', role: 'supplier' } as never)
    const retrieve = stripeWith(PI)

    const result = await resume(clientFor('supplier-1'), 'supplier-1')

    expect(result).toEqual({ ok: false, reason: 'not_found' })
    expect(JSON.stringify(result)).not.toContain(SECRET)
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('the buyer filter alone also stops a supplier, even if the role check were bypassed', async () => {
    // Profile says reseller, but the caller is the supplier RLS lets through.
    const retrieve = stripeWith(PI)

    expect(await resume(clientFor('supplier-1'), 'supplier-1')).toEqual({ ok: false, reason: 'not_found' })
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('order query error: not_found', async () => {
    expect(await resume(clientFor('buyer-1', ORDER, { message: 'boom' }))).toEqual({ ok: false, reason: 'not_found' })
  })
})

describe('getResumablePayment: order and PaymentIntent state', () => {
  it.each(['Paid', 'Payment Failed', 'Shipped', 'Completed'])('%s order: status only, no secret, Stripe not called', async (status) => {
    const retrieve = stripeWith(PI)

    const result = await resume(clientFor('buyer-1', { ...ORDER, status }))

    expect(result).toEqual({
      ok: true,
      payment: { orderStatus: status, resumable: false, amount: 25000, currency: 'gbp' },
      summary: SUMMARY,
    })
    expect(retrieve).not.toHaveBeenCalled()
  })

  it.each(['requires_payment_method', 'requires_confirmation', 'requires_action'])('PaymentIntent %s: resumable with the secret', async (status) => {
    stripeWith({ ...PI, status })

    const result = await resume(clientFor('buyer-1'))

    expect(result.ok && result.payment).toEqual({ orderStatus: 'Pending', resumable: true, clientSecret: SECRET, amount: 25000, currency: 'gbp' })
  })

  it.each(['requires_capture', 'processing', 'succeeded', 'canceled'])('PaymentIntent %s: not resumable, no secret, current order status', async (status) => {
    stripeWith({ ...PI, status })

    const result = await resume(clientFor('buyer-1'))

    expect(result.ok && result.payment).toEqual({ orderStatus: 'Pending', resumable: false, amount: 25000, currency: 'gbp' })
    expect(JSON.stringify(result)).not.toContain(SECRET)
  })

  it('a payable PaymentIntent without a client secret: unavailable', async () => {
    stripeWith({ ...PI, client_secret: null })

    expect(await resume(clientFor('buyer-1'))).toEqual({ ok: false, reason: 'unavailable' })
  })
})

describe('getResumablePayment: PaymentIntent must match the order', () => {
  it.each([
    ['buyer metadata', { metadata: { ...PI.metadata, buyerId: 'buyer-2' } }],
    ['listing metadata', { metadata: { ...PI.metadata, listingId: 'listing-9' } }],
    ['missing metadata', { metadata: {} }],
    ['amount', { amount: 24999 }],
    ['currency', { currency: 'usd' }],
    ['capture method', { capture_method: 'automatic' }],
  ])('%s mismatch: not_found, no secret, logged without the secret', async (_name, change) => {
    stripeWith({ ...PI, ...change })

    const result = await resume(clientFor('buyer-1'))

    expect(result).toEqual({ ok: false, reason: 'not_found' })
    expect(logs).toEqual([['Payment resume refused for order order-1: the PaymentIntent does not match the order.']])
    expectSecretNeverLogged()
  })

  it('Stripe retrieval failure: unavailable; only the order id is logged, not the Stripe error', async () => {
    stripeWith(new Error(`stripe exploded near ${SECRET}`))

    expect(await resume(clientFor('buyer-1'))).toEqual({ ok: false, reason: 'unavailable' })
    expect(logs).toEqual([['Could not retrieve the PaymentIntent for order order-1.']])
    expectSecretNeverLogged()
  })

  it('a successful resume logs nothing', async () => {
    stripeWith(PI)

    await resume(clientFor('buyer-1'))

    expect(logs).toEqual([])
  })
})
