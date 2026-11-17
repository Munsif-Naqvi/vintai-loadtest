import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  checkoutFormProps: vi.fn(),
  resultStatus: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => mocks.client) }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`)
  }),
}))
vi.mock('@/features/orders/components/checkout-form', () => ({
  CheckoutForm: (props: unknown) => {
    mocks.checkoutFormProps(props)
    return <div data-testid="checkout-form" />
  },
}))
vi.mock('@/features/orders/components/order-result-display', () => ({
  OrderResultDisplay: ({ status }: { status: string }) => {
    mocks.resultStatus(status)
    return <div data-testid="result">{status}</div>
  },
}))

import { getProfileById } from '../../../features/auth/queries/get-profile-by-id'
import { getStripeClient } from '../../../lib/stripe/client'
import CheckoutPage from '@/app/checkout/[orderId]/page'

// The existing web checkout page, through the REAL shared core: it must
// never hand a supplier (whom RLS lets read the order) the buyer's client
// secret, and must keep its behaviour for the buyer.

const SECRET = 'pi_1_secret_DO_NOT_LEAK'
const ORDER = {
  id: 'order-1',
  buyer_id: 'buyer-1',
  status: 'Pending',
  listing_id: 'listing-1',
  quantity: 2,
  unit_price: 125,
  total_price: 250,
  listing_title: 'Denim Bale',
  stripe_payment_intent_id: 'pi_1',
}
const PI = {
  status: 'requires_payment_method',
  client_secret: SECRET,
  amount: 25000,
  currency: 'gbp',
  capture_method: 'manual',
  metadata: { buyerId: 'buyer-1', listingId: 'listing-1' },
}

// Cookie client for the caller. RLS shows the order to the buyer AND the
// listing's supplier; the .eq filters then apply.
function cookieClient(callerId: string | null, order: Record<string, unknown> = ORDER) {
  const filters: Array<[string, unknown]> = []
  const query = {
    eq: vi.fn((c: string, v: unknown) => (filters.push([c, v]), query)),
    maybeSingle: vi.fn(async () => {
      const visible = callerId === 'buyer-1' || callerId === 'supplier-1'
      return { data: visible && filters.every(([c, v]) => order[c] === v) ? order : null, error: null }
    }),
  }
  mocks.client = {
    auth: { getUser: vi.fn(async () => ({ data: { user: callerId ? { id: callerId } : null } })) },
    from: vi.fn(() => ({ select: vi.fn(() => query) })),
  }
  return query
}

function stripeWith(pi: Record<string, unknown>) {
  const retrieve = vi.fn(async () => pi)
  vi.mocked(getStripeClient).mockReturnValue({ paymentIntents: { retrieve } } as never)
  return retrieve
}

const render = async () => renderToStaticMarkup(await CheckoutPage({ params: Promise.resolve({ orderId: 'order-1' }) }))

beforeEach(() => {
  mocks.checkoutFormProps.mockReset()
  mocks.resultStatus.mockReset()
  vi.mocked(getProfileById).mockReset().mockImplementation(async (_s, id) =>
    ({ id, role: id === 'supplier-1' ? 'supplier' : 'reseller' }) as never
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('/checkout/[orderId] → getResumablePayment', () => {
  it('buyer, Pending, payable: the summary and the payment form with the secret, as before', async () => {
    const query = cookieClient('buyer-1')
    stripeWith(PI)

    const html = await render()

    expect(query.eq).toHaveBeenCalledWith('buyer_id', 'buyer-1')
    expect(html).toContain('Denim Bale')
    expect(html).toContain('Quantity: 2')
    expect(mocks.checkoutFormProps).toHaveBeenCalledWith({ orderId: 'order-1', clientSecret: SECRET })
  })

  it('SECURITY: the listing’s supplier gets 404, never the buyer’s client secret', async () => {
    cookieClient('supplier-1')
    const retrieve = stripeWith(PI)

    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mocks.checkoutFormProps).not.toHaveBeenCalled()
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('another buyer gets 404', async () => {
    cookieClient('buyer-2')
    stripeWith(PI)

    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mocks.checkoutFormProps).not.toHaveBeenCalled()
  })

  it('a PaymentIntent that does not match the order: 404, no form', async () => {
    cookieClient('buyer-1')
    stripeWith({ ...PI, amount: 1 })

    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mocks.checkoutFormProps).not.toHaveBeenCalled()
  })

  it.each([
    ['Paid', 'Paid'],
    ['Payment Failed', 'Payment Failed'],
    ['Shipped', 'Paid'],
    ['Completed', 'Paid'],
  ])('%s order: the outcome, no payment form (unchanged)', async (status, shown) => {
    cookieClient('buyer-1', { ...ORDER, status })

    await render()

    expect(mocks.resultStatus).toHaveBeenCalledWith(shown)
    expect(mocks.checkoutFormProps).not.toHaveBeenCalled()
  })

  it.each(['requires_capture', 'processing', 'succeeded', 'canceled'])('Pending with a %s PaymentIntent: a confirming message, no form, no secret', async (status) => {
    cookieClient('buyer-1')
    stripeWith({ ...PI, status })

    const html = await render()

    expect(html).toContain('Your payment is being confirmed')
    expect(html).not.toContain(SECRET)
    expect(mocks.checkoutFormProps).not.toHaveBeenCalled()
  })

  it('Pending order, declined PaymentIntent (webhook not processed yet): the failure, no form, no secret', async () => {
    cookieClient('buyer-1')
    stripeWith({ ...PI, latest_charge: 'ch_declined', last_payment_error: { type: 'card_error', code: 'card_declined' } })

    const html = await render()

    expect(mocks.resultStatus).toHaveBeenCalledWith('Payment Failed')
    expect(html).not.toContain('Your payment is being confirmed')
    expect(html).not.toContain(SECRET)
    expect(mocks.checkoutFormProps).not.toHaveBeenCalled()
  })

  it('Pending order, never-attempted PaymentIntent: the payment form with the secret', async () => {
    cookieClient('buyer-1')
    stripeWith({ ...PI, latest_charge: null, last_payment_error: null })

    await render()

    expect(mocks.checkoutFormProps).toHaveBeenCalledWith({ orderId: 'order-1', clientSecret: SECRET })
  })

  it('Stripe unreachable: the existing "could not be loaded" message', async () => {
    cookieClient('buyer-1')
    vi.mocked(getStripeClient).mockReturnValue({ paymentIntents: { retrieve: vi.fn().mockRejectedValue(new Error('down')) } } as never)

    expect(await render()).toContain('This order could not be loaded for payment. Please contact support.')
  })

  it('signed out: redirected to sign in (unchanged)', async () => {
    cookieClient(null)

    await expect(render()).rejects.toThrow('NEXT_REDIRECT:/sign-in')
  })
})
