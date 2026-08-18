import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: vi.fn() }))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: vi.fn() }))
vi.mock('@/features/listings/queries/get-published-listing-by-id', () => ({ getPublishedListingById: vi.fn() }))
vi.mock('@/lib/stripe/client', () => ({ getStripeClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getProfileById } from '@/features/auth/queries/get-profile-by-id'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import { getStripeClient } from '@/lib/stripe/client'
import { initiatePurchase } from '../actions/initiate-purchase'

const RESELLER = { id: 'buyer-1', role: 'reseller', supplier_verification_status: 'NotApplied' }
const SUPPLIER = { id: 'supplier-1', role: 'supplier', supplier_verification_status: 'Verified' }

const LISTING = { id: 'listing-1', title: 'Denim Bale — Grade A', price: 250.0, available_quantity: 10 }

function makeSupabase() {
  return { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'buyer-1' } } }) } }
}

function makeStripe(options: { createImpl?: () => Promise<unknown>; cancelImpl?: () => Promise<unknown> } = {}) {
  const create =
    options.createImpl ??
    vi.fn().mockResolvedValue({ id: 'pi_123', client_secret: 'pi_123_secret_abc' })
  const cancel = options.cancelImpl ?? vi.fn().mockResolvedValue({})
  return { paymentIntents: { create, cancel } }
}

function makeServiceClient(options: { insertError?: unknown; insertedId?: string } = {}) {
  const single = vi.fn().mockResolvedValue({
    data: options.insertError ? null : { id: options.insertedId ?? 'order-1' },
    error: options.insertError ?? null,
  })
  const select = vi.fn(() => ({ single }))
  const insert = vi.fn(() => ({ select }))
  return { from: vi.fn(() => ({ insert })), _insert: insert }
}

beforeEach(() => {
  vi.mocked(getProfileById).mockReset()
  vi.mocked(getPublishedListingById).mockReset()
  vi.mocked(getStripeClient).mockReset()
  vi.mocked(createServiceRoleClient).mockReset()
})

describe('initiatePurchase — manual capture (corrected flow)', () => {
  it('creates the PaymentIntent with capture_method: manual — this is the core of the corrected flow', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    await initiatePurchase('listing-1', 2)

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ capture_method: 'manual' }),
      expect.anything()
    )
  })

  it('still computes the amount from authoritative DB price × quantity, in cents', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(makeServiceClient() as any)

    await initiatePurchase('listing-1', 3)

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 75000, currency: 'usd' }),
      expect.anything()
    )
  })

  it('rejects a non-reseller', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(SUPPLIER as any)

    const result = await initiatePurchase('listing-1', 1)

    expect(result.success).toBe(false)
  })

  it('inserts the order as Pending, unit_price/total_price from the DB, never from any client input', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    vi.mocked(getStripeClient).mockReturnValue(makeStripe() as any)
    const serviceClient = makeServiceClient({ insertedId: 'order-99' })
    vi.mocked(createServiceRoleClient).mockReturnValue(serviceClient as any)

    await initiatePurchase('listing-1', 2)

    const insertCallArg = serviceClient._insert.mock.calls[0][0]
    expect(insertCallArg).toMatchObject({
      buyer_id: 'buyer-1',
      quantity: 2,
      unit_price: 250.0,
      total_price: 500.0,
      status: 'Pending',
      stripe_payment_intent_id: 'pi_123',
    })
  })

  it('cancels the orphaned (uncaptured) authorization if the order insert fails after Stripe already created it', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue(LISTING as any)
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)
    vi.mocked(createServiceRoleClient).mockReturnValue(
      makeServiceClient({ insertError: { message: 'db unreachable' } }) as any
    )

    const result = await initiatePurchase('listing-1', 1)

    expect(result.success).toBe(false)
    expect(stripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_123')
  })

  it('preliminary stock check rejects an over-quantity request without ever calling Stripe', async () => {
    vi.mocked(createClient).mockResolvedValue(makeSupabase() as any)
    vi.mocked(getProfileById).mockResolvedValue(RESELLER as any)
    vi.mocked(getPublishedListingById).mockResolvedValue({ ...LISTING, available_quantity: 1 } as any)
    const stripe = makeStripe()
    vi.mocked(getStripeClient).mockReturnValue(stripe as any)

    const result = await initiatePurchase('listing-1', 5)

    expect(result.success).toBe(false)
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled()
  })
})