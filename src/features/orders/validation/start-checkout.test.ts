import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./initiate-purchase', () => ({ initiatePurchase: vi.fn() }))

import { initiatePurchase } from '../actions/initiate-purchase'
import { startCheckout } from '../actions/start-checkout'

beforeEach(() => {
  vi.mocked(initiatePurchase).mockReset()
})

describe('startCheckout', () => {
  it('redirects to /checkout/{orderId} on success (does not modify initiatePurchase itself)', async () => {
    vi.mocked(initiatePurchase).mockResolvedValue({
      success: true,
      clientSecret: 'pi_123_secret_abc',
      orderId: 'order-99',
    })

    await expect(startCheckout('listing-1', 2)).rejects.toThrow('NEXT_REDIRECT')

    expect(initiatePurchase).toHaveBeenCalledWith('listing-1', 2)
  })

  it('the redirect target is specifically /checkout/{orderId}', async () => {
    vi.mocked(initiatePurchase).mockResolvedValue({
      success: true,
      clientSecret: 'pi_123_secret_abc',
      orderId: 'order-99',
    })

    try {
      await startCheckout('listing-1', 2)
      expect.unreachable('should have thrown a redirect')
    } catch (error) {
      expect((error as { digest?: string }).digest).toContain('/checkout/order-99')
    }
  })

  it('returns the failure result directly, without redirecting, on failure', async () => {
    vi.mocked(initiatePurchase).mockResolvedValue({
      success: false,
      error: 'Only resellers can make purchases.',
    })

    const result = await startCheckout('listing-1', 2)

    expect(result).toEqual({ success: false, error: 'Only resellers can make purchases.' })
  })
})