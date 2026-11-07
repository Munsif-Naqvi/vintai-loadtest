import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/orders/server/initiate-purchase-core', () => ({ initiatePurchaseCore: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { initiatePurchaseCore } from '../server/initiate-purchase-core'
import { initiatePurchase } from '../actions/initiate-purchase'

// The web Server Action keeps cookie auth, its signature and result
// contract, and delegates to the shared core. Behaviour through the real
// core is covered by initiate-purchase.test.ts.

const SHIPPING = {
  recipientName: 'Jane',
  phone: '+44 20 7946 0958',
  addressLine1: '10 Downing Street',
  addressLine2: null,
  city: 'London',
  state: null,
  postalCode: 'SW1A 2AA',
  country: 'GB',
}

function signedIn(user: object | null = { id: 'buyer-1' }) {
  const supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) } }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
  vi.mocked(initiatePurchaseCore).mockReset()
})

describe('initiatePurchase → initiatePurchaseCore', () => {
  it('passes the cookie client, the user and the checkout input; returns the core result unchanged', async () => {
    const supabase = signedIn()
    const coreResult = { success: true as const, clientSecret: 's', orderId: 'order-1', addressRecognized: null }
    vi.mocked(initiatePurchaseCore).mockResolvedValue(coreResult)

    const result = await initiatePurchase('listing-1', 2, SHIPPING as never)

    expect(initiatePurchaseCore).toHaveBeenCalledWith(
      { supabase, user: { id: 'buyer-1' } },
      { listingId: 'listing-1', quantity: 2, shipping: SHIPPING }
    )
    expect(result).toBe(coreResult)
  })

  it('signed out: the existing error, core never called', async () => {
    signedIn(null)

    expect(await initiatePurchase('listing-1', 2, SHIPPING as never)).toEqual({
      success: false,
      error: 'You must be signed in to make a purchase.',
    })
    expect(initiatePurchaseCore).not.toHaveBeenCalled()
  })
})
