import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RecentOrdersCard } from './recent-orders-card'

describe('RecentOrdersCard', () => {
  it('renders the listing cover image when one exists for the order', () => {
    const order = {
      id: 'order-1',
      order_number: 'ORD-1001',
      listing_id: 'listing-1',
      listing_title: 'Vintage Denim Jacket',
      buyer_display_name: 'Alex Buyer',
      status: 'Paid' as const,
      created_at: '2026-08-28T12:00:00.000Z',
      updated_at: '2026-08-28T12:00:00.000Z',
      quantity: 1,
      unit_price: 120,
      total_price: 120,
      recipient_name: 'Alex Buyer',
      phone: '+447700900123',
      address: '1 Example Street',
      address_line_2: null,
      city: 'London',
      state: null,
      postal_code: 'SW1A 1AA',
      country: 'GB',
      address_recognized: true,
      buyer_id: 'buyer-1',
      stripe_payment_intent_id: 'pi_123',
    }

    const html = renderToStaticMarkup(
      <RecentOrdersCard
        orders={[order]}
        coverUrlByListingId={{ 'listing-1': 'https://cdn.example.com/listing-cover.jpg' }}
      />
    )

    expect(html).toContain('https://cdn.example.com/listing-cover.jpg')
  })
})
