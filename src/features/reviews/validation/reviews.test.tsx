import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type * as ReviewQueries from '../queries/get-reviews'

// The server action, queries and pages run for real against mocked
// Supabase clients; page tests mock the query module instead.
const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  profile: vi.fn(),
  revalidatePath: vi.fn(),
  ownedOrder: vi.fn(),
  currentProfile: vi.fn(),
  ownReviews: vi.fn(),
  notFound: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }),
}))
vi.mock('@/features/auth/queries/get-profile-by-id', () => ({ getProfileById: mocks.profile }))
vi.mock('@/features/auth/server/get-current-user-profile', () => ({ getCurrentUserProfile: mocks.currentProfile }))
vi.mock('@/features/orders/queries/get-owned-order', () => ({ getOwnedOrder: mocks.ownedOrder }))
vi.mock('../queries/get-reviews', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOwnOrderReviews: mocks.ownReviews,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    mocks.notFound()
    throw new Error('NEXT_NOT_FOUND')
  },
}))

import { submitOrderReviewsSchema, formatRatingAverage, REVIEW_TEXT_MAX_LENGTH } from './submit-order-reviews'
import { submitOrderReviews } from '../actions/submit-order-reviews'
import { ReviewsSection } from '../components/reviews-section'
import { OrderReviewCard } from '../components/order-review-card'
import { RatingSummary } from '../components/rating-summary'
import { ListingCard } from '@/features/listings/components/listing-card'
import ResellerOrderDetailPage from '@/app/reseller/orders/[orderId]/page'
import type { ReviewSummaryResult } from '../types'

const actualQueries = () => vi.importActual<typeof ReviewQueries>('../queries/get-reviews')

const ORDER_ID = '7e71e000-0000-4000-8000-00000000f005'

function form(fields: Record<string, string | undefined>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) data.set(key, value)
  return data
}
const validForm = (patch: Record<string, string | undefined> = {}) =>
  form({ listing_rating: '5', listing_text: '', supplier_rating: '4', supplier_text: '', ...patch })

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'buyer-1' } } })
  mocks.profile.mockResolvedValue({ id: 'buyer-1', role: 'reseller' })
  mocks.rpc.mockResolvedValue({ data: [{ outcome: 'submitted' }], error: null })
})

// ---------------------------------------------------------------------------

describe('submitOrderReviewsSchema', () => {
  const parse = (patch: Record<string, unknown> = {}) =>
    submitOrderReviewsSchema.safeParse({ listing_rating: '5', listing_text: null, supplier_rating: '4', supplier_text: null, ...patch })

  it('both ratings are required whole numbers from 1 to 5', () => {
    expect(parse().success).toBe(true)
    for (const bad of [null, '', '0', '6', '3.5', 'abc', '-1']) {
      expect(parse({ listing_rating: bad }).success).toBe(false)
      expect(parse({ supplier_rating: bad }).success).toBe(false)
    }
    expect(parse({ listing_rating: '1', supplier_rating: '5' }).success).toBe(true)
  })

  it('texts are optional and independent: trimmed, blank = none', () => {
    const result = parse({ listing_text: '  Great bale.  ', supplier_text: '   \n ' })
    expect(result.success && result.data).toEqual({ listing_rating: 5, listing_text: 'Great bale.', supplier_rating: 4, supplier_text: null })
    const onlySupplier = parse({ listing_text: '', supplier_text: 'Quick dispatch' })
    expect(onlySupplier.success && [onlySupplier.data.listing_text, onlySupplier.data.supplier_text]).toEqual([null, 'Quick dispatch'])
  })

  it('texts are limited to 2000 characters, counted as characters', () => {
    expect(parse({ listing_text: 'a'.repeat(REVIEW_TEXT_MAX_LENGTH) }).success).toBe(true)
    expect(parse({ listing_text: 'a'.repeat(REVIEW_TEXT_MAX_LENGTH + 1) }).success).toBe(false)
    expect(parse({ supplier_text: '😀'.repeat(REVIEW_TEXT_MAX_LENGTH) }).success).toBe(true)
    expect(parse({ supplier_text: '😀'.repeat(REVIEW_TEXT_MAX_LENGTH + 1) }).success).toBe(false)
  })
})

describe('formatRatingAverage (display rounding only)', () => {
  it('rounds the unrounded mean to one decimal', () => {
    expect(formatRatingAverage(14 / 3)).toBe('4.7')
    expect(formatRatingAverage(3.5)).toBe('3.5')
    expect(formatRatingAverage(4)).toBe('4.0')
    expect(formatRatingAverage(4.25)).toBe('4.3')
    expect(formatRatingAverage(1)).toBe('1.0')
  })
})

// ---------------------------------------------------------------------------

describe('submitOrderReviews (server action)', () => {
  it('invalid input never reaches the database, and reports each field', async () => {
    const result = await submitOrderReviews(ORDER_ID, null, validForm({ listing_rating: undefined, supplier_rating: '9' }))
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.fieldErrors?.listing_rating).toMatch(/Choose a listing rating/)
    expect(result.fieldErrors?.supplier_rating).toMatch(/1 to 5/)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('signed-out users and non-resellers are refused before the database', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect(await submitOrderReviews(ORDER_ID, null, validForm())).toMatchObject({ success: false, error: expect.stringMatching(/signed in/) })
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'supplier-1' } } })
    mocks.profile.mockResolvedValue({ id: 'supplier-1', role: 'supplier' })
    expect(await submitOrderReviews(ORDER_ID, null, validForm())).toMatchObject({ success: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('calls submit_order_reviews with the order, both ratings and trimmed (or null) texts', async () => {
    const result = await submitOrderReviews(ORDER_ID, null, validForm({ listing_text: '  As described ', supplier_text: '  ' }))
    expect(mocks.rpc).toHaveBeenCalledWith('submit_order_reviews', {
      p_order_id: ORDER_ID, p_listing_rating: 5, p_listing_body: 'As described', p_supplier_rating: 4, p_supplier_body: null,
    })
    expect(result).toEqual({ success: true, outcome: 'submitted' })
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/reseller/orders/${ORDER_ID}`)
  })

  it('a retry of a saved review is reported as already reviewed (safe to repeat)', async () => {
    mocks.rpc.mockResolvedValue({ data: [{ outcome: 'already_reviewed' }], error: null })
    expect(await submitOrderReviews(ORDER_ID, null, validForm())).toEqual({ success: true, outcome: 'already_reviewed' })
  })

  it('maps every refusal from the database to a clear error', async () => {
    const cases: [string, RegExp][] = [
      ['not_completed', /Only completed orders/],
      ['not_found', /does not exist, or does not belong to you/],
      ['not_eligible', /can’t be reviewed from this account/],
      ['not_authenticated', /signed in/],
    ]
    for (const [outcome, message] of cases) {
      mocks.rpc.mockResolvedValue({ data: [{ outcome }], error: null })
      expect(await submitOrderReviews(ORDER_ID, null, validForm())).toEqual({ success: false, error: expect.stringMatching(message) })
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  it('a database error is reported without its details', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'secret detail' } })
    const result = await submitOrderReviews(ORDER_ID, null, validForm())
    expect(result).toEqual({ success: false, error: 'Your review could not be saved. Please try again.' })
    consoleError.mockRestore()
  })
})

// ---------------------------------------------------------------------------

describe('review queries', () => {
  const rpcClient = (result: { data: unknown; error: unknown }) => {
    const rpc = vi.fn().mockResolvedValue(result)
    return { client: { rpc } as never, rpc }
  }
  const payload = {
    rating_count: 3, rating_average: '4.6666666666666667', written_count: 1,
    items: [{ id: 'r1', rating: 5, body: 'Great', created_at: '2026-10-18T10:00:00Z', reviewer_initial: 'J', verified_purchase: true, buyer_id: 'leak', order_id: 'leak' }],
  }

  it('listing reviews: get_listing_reviews with a display limit; unrounded average; unknown fields stripped', async () => {
    const { getListingReviews } = await actualQueries()
    const { client, rpc } = rpcClient({ data: payload, error: null })
    const result = await getListingReviews(client, 'listing-1')
    expect(rpc).toHaveBeenCalledWith('get_listing_reviews', { p_listing_id: 'listing-1', p_limit: 10, p_offset: 0 })
    if (!result.ok || !result.summary) throw new Error('expected a summary')
    expect(result.summary.ratingAverage).toBeCloseTo(14 / 3, 10)
    expect(result.summary.ratingCount).toBe(3)
    expect(result.summary.reviews[0]).toEqual({ id: 'r1', rating: 5, body: 'Great', created_at: '2026-10-18T10:00:00Z', reviewer_initial: 'J', verified_purchase: true })
  })

  it('supplier reviews use get_supplier_reviews (never the listing function)', async () => {
    const { getSupplierReviews } = await actualQueries()
    const { client, rpc } = rpcClient({ data: payload, error: null })
    await getSupplierReviews(client, 'supplier-1')
    expect(rpc).toHaveBeenCalledWith('get_supplier_reviews', { p_supplier_id: 'supplier-1', p_limit: 10, p_offset: 0 })
  })

  it('no reviews: count 0 and no average; not public: summary null; failure: ok false', async () => {
    const { getListingReviews } = await actualQueries()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await getListingReviews(rpcClient({ data: { rating_count: 0, rating_average: null, written_count: 0, items: [] }, error: null }).client, 'l'))
      .toEqual({ ok: true, summary: { ratingCount: 0, ratingAverage: null, writtenCount: 0, reviews: [] } })
    expect(await getListingReviews(rpcClient({ data: null, error: null }).client, 'l')).toEqual({ ok: true, summary: null })
    expect(await getListingReviews(rpcClient({ data: null, error: { code: 'x', message: 'y' } }).client, 'l')).toEqual({ ok: false })
    expect(await getListingReviews(rpcClient({ data: { rating_count: 1, items: 'nope' }, error: null }).client, 'l')).toEqual({ ok: false })
    expect(await getListingReviews(rpcClient({ data: { ...payload, items: [{ ...payload.items[0], rating: 7 }] }, error: null }).client, 'l')).toEqual({ ok: false })
    consoleError.mockRestore()
  })

  it('own order reviews: reads both tables by order id; failure is not "unreviewed"', async () => {
    const { getOwnOrderReviews } = await actualQueries()
    const calls: [string, unknown][] = []
    const client = (results: Record<string, { data: unknown; error: unknown }>) => ({
      from: (table: string) => ({
        select: () => ({
          eq: (column: string, value: unknown) => {
            calls.push([table, value])
            expect(column).toBe('order_id')
            return { maybeSingle: async () => results[table] }
          },
        }),
      }),
    }) as never
    expect(await getOwnOrderReviews(client({
      listing_reviews: { data: { rating: 5, body: 'Great' }, error: null },
      supplier_reviews: { data: { rating: 4, body: null }, error: null },
    }), ORDER_ID)).toEqual({ ok: true, listing: { rating: 5, body: 'Great' }, supplier: { rating: 4, body: null } })
    expect(calls).toEqual([['listing_reviews', ORDER_ID], ['supplier_reviews', ORDER_ID]])
    expect(await getOwnOrderReviews(client({
      listing_reviews: { data: null, error: null }, supplier_reviews: { data: null, error: null },
    }), ORDER_ID)).toEqual({ ok: true, listing: null, supplier: null })
    expect(await getOwnOrderReviews(client({
      listing_reviews: { data: null, error: { message: 'x' } }, supplier_reviews: { data: null, error: null },
    }), ORDER_ID)).toEqual({ ok: false })
  })
})

// ---------------------------------------------------------------------------

describe('ReviewsSection', () => {
  const render = (result: ReviewSummaryResult) =>
    renderToStaticMarkup(<ReviewsSection id="listing-reviews" title="Listing reviews" subject="listing" result={result} />)
  const review = (n: number, body: string) => ({ id: `r${n}`, rating: 4 as const, body, created_at: '2026-10-18T10:00:00Z', reviewer_initial: 'J', verified_purchase: true })

  it('no reviews (or not public): "No reviews yet", never a 0.0 rating', () => {
    for (const result of [
      { ok: true as const, summary: { ratingCount: 0, ratingAverage: null, writtenCount: 0, reviews: [] } },
      { ok: true as const, summary: null },
    ]) {
      const html = render(result)
      expect(html).toContain('No reviews yet.')
      expect(html).not.toContain('0.0')
      expect(html).not.toContain('★')
    }
  })

  it('ratings without text still show the average and count', () => {
    const html = render({ ok: true, summary: { ratingCount: 1, ratingAverage: 2, writtenCount: 0, reviews: [] } })
    expect(html).toContain('>2.0</span>')
    expect(html).toContain('1 rating from verified purchases of this listing')
    expect(html).toContain('aria-label="Rated 2.0 out of 5"')
    expect(html).not.toContain('<ul')
  })

  it('written reviews: stars, verified purchase, initial only, and the text escaped as plain text', () => {
    const html = render({
      ok: true,
      summary: { ratingCount: 12, ratingAverage: 4.25, writtenCount: 12, reviews: [review(1, '<script>alert(1)</script> Great\nbale')] },
    })
    expect(html).toContain('>4.3</span>')
    expect(html).toContain('12 ratings')
    expect(html).toContain('✓ Verified purchase')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; Great')
    expect(html).not.toContain('<script>')
    expect(html).toContain('whitespace-pre-line')
    expect(html).toContain('Showing the 1 newest of 12 written reviews.')
  })

  it('a failed read is an error, not "No reviews yet"', () => {
    const html = render({ ok: false })
    expect(html).toContain('Reviews couldn&#x27;t be loaded right now')
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('No reviews yet')
  })
})

describe('OrderReviewCard', () => {
  const render = (reviews: Parameters<typeof OrderReviewCard>[0]['reviews']) =>
    renderToStaticMarkup(<OrderReviewCard orderId={ORDER_ID} reviews={reviews} />)

  it('unreviewed: one form with two required star ratings and two optional texts', () => {
    const html = render({ ok: true, listing: null, supplier: null })
    for (const name of ['listing_rating', 'supplier_rating']) {
      const radios = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`, 'g')) ?? []
      expect(radios).toHaveLength(5)
      expect(radios.every((radio) => radio.includes('type="radio"') && radio.includes('required=""'))).toBe(true)
      expect(radios.map((radio) => radio.match(/value="(\d)"/)![1])).toEqual(['1', '2', '3', '4', '5'])
    }
    expect(html).toMatch(/<textarea[^>]*name="listing_text"[^>]*maxLength="2000"/)
    expect(html).toMatch(/<textarea[^>]*name="supplier_text"[^>]*maxLength="2000"/)
    expect(html).not.toMatch(/<textarea[^>]*required/)
    expect(html).toContain('Listing review (optional)')
    expect(html).toContain('Supplier review (optional)')
    expect(html).toContain('Post review')
  })

  it('reviewed: the submitted review read-only, no form', () => {
    const html = render({ ok: true, listing: { rating: 5, body: 'Great' }, supplier: { rating: 4, body: null } })
    expect(html).not.toContain('<form')
    expect(html).toContain('Thanks for your review')
    expect(html).toContain('aria-label="5 out of 5 stars"')
    expect(html).toContain('aria-label="4 out of 5 stars"')
    expect(html).toContain('Great')
  })

  it('a failed lookup shows an error instead of a form', () => {
    const html = render({ ok: false })
    expect(html).not.toContain('<form')
    expect(html).toContain('role="alert"')
  })
})

// ---------------------------------------------------------------------------

describe('/reseller/orders/[orderId] page', () => {
  const order = (status: string) => ({
    id: ORDER_ID, order_number: 'VNT-1', listing_id: 'l1', buyer_id: 'buyer-1', quantity: 1, unit_price: 100, total_price: 100,
    listing_title: 'Denim bale', status, stripe_payment_intent_id: 'pi', created_at: '2026-10-18T10:00:00Z', updated_at: '2026-10-18T10:00:00Z',
    recipient_name: null, phone: null, address: null, address_line_2: null, city: null, state: null, postal_code: null, country: null, address_recognized: null,
  })
  const renderPage = async () => renderToStaticMarkup(await ResellerOrderDetailPage({ params: Promise.resolve({ orderId: ORDER_ID }) }))

  beforeEach(() => {
    mocks.currentProfile.mockResolvedValue({ id: 'buyer-1', role: 'reseller' })
  })

  it('a Completed order shows the review form', async () => {
    mocks.ownedOrder.mockResolvedValue(order('Completed'))
    mocks.ownReviews.mockResolvedValue({ ok: true, listing: null, supplier: null })
    const html = await renderPage()
    expect(mocks.ownReviews).toHaveBeenCalledWith(expect.anything(), ORDER_ID)
    expect(html).toContain('Review this purchase')
    expect(html).toContain('name="listing_rating"')
  })

  it('Pending, Paid, Shipped and Payment Failed orders have no review entry point', async () => {
    for (const status of ['Pending', 'Paid', 'Shipped', 'Payment Failed']) {
      mocks.ownedOrder.mockResolvedValue(order(status))
      const html = await renderPage()
      expect(html).not.toContain('Review this purchase')
    }
    expect(mocks.ownReviews).not.toHaveBeenCalled()
  })

  it('another buyer’s (or a missing) order still 404s', async () => {
    mocks.ownedOrder.mockResolvedValue(null)
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND')
  })
})

// ---------------------------------------------------------------------------

describe('getListingRatings (batched card ratings)', () => {
  it('no listings: no database call', async () => {
    const { getListingRatings } = await actualQueries()
    const rpc = vi.fn()
    expect((await getListingRatings({ rpc } as never, [])).size).toBe(0)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('one call for a page of listings (deduplicated); rows map to { average, count }', async () => {
    const { getListingRatings } = await actualQueries()
    const rpc = vi.fn().mockResolvedValue({
      data: [{ listing_id: 'a', rating_count: 12, rating_average: '4.75' }, { listing_id: 'b', rating_count: '3', rating_average: 2 }],
      error: null,
    })
    const ratings = await getListingRatings({ rpc } as never, ['a', 'b', 'a', 'c'])
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('get_listing_rating_summaries', { p_listing_ids: ['a', 'b', 'c'] })
    expect([...ratings]).toEqual([['a', { average: 4.75, count: 12 }], ['b', { average: 2, count: 3 }]])
    expect(ratings.has('c')).toBe(false) // unrated listings are absent
  })

  it('batches beyond 200 ids, and a failed or malformed read yields no ratings (cards unchanged)', async () => {
    const { getListingRatings } = await actualQueries()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null })
    await getListingRatings({ rpc } as never, Array.from({ length: 450 }, (_, i) => `id-${i}`))
    expect(rpc.mock.calls.map(([, args]) => args.p_listing_ids.length)).toEqual([200, 200, 50])
    expect((await getListingRatings({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'x', message: 'y' } }) } as never, ['a'])).size).toBe(0)
    expect((await getListingRatings({ rpc: vi.fn().mockResolvedValue({ data: [{ listing_id: 'a' }], error: null }) } as never, ['a'])).size).toBe(0)
    expect((await getListingRatings({ rpc: vi.fn().mockResolvedValue({ data: [{ listing_id: 'a', rating_count: 0, rating_average: null }], error: null }) } as never, ['a'])).size).toBe(0)
    consoleError.mockRestore()
  })
})

describe('getSupplierRatings (batched directory ratings)', () => {
  it('calls get_supplier_rating_summaries with the supplier ids and maps supplier_id rows', async () => {
    const { getSupplierRatings } = await actualQueries()
    const rpc = vi.fn().mockResolvedValue({ data: [{ supplier_id: 's1', rating_count: 27, rating_average: '4.87' }], error: null })
    const ratings = await getSupplierRatings({ rpc } as never, ['s1', 's2', 's1'])
    expect(rpc).toHaveBeenCalledWith('get_supplier_rating_summaries', { p_supplier_ids: ['s1', 's2'] })
    expect([...ratings]).toEqual([['s1', { average: 4.87, count: 27 }]])
  })

  it('no suppliers: no call; a failed read: no ratings', async () => {
    const { getSupplierRatings } = await actualQueries()
    const rpc = vi.fn()
    expect((await getSupplierRatings({ rpc } as never, [])).size).toBe(0)
    expect(rpc).not.toHaveBeenCalled()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await getSupplierRatings({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'x', message: 'y' } }) } as never, ['s1'])).size).toBe(0)
    consoleError.mockRestore()
  })
})

describe('RatingSummary', () => {
  const text = (html: string) => html.replace(/<span class="sr-only">.*?<\/span>/g, '').replace(/<[^>]+>/g, '')

  it('compact (cards): ★ 4.8 (12); reviews (supplier header): ★ 4.9 (27 reviews)', () => {
    expect(text(renderToStaticMarkup(<RatingSummary average={4.75} count={12} />))).toBe('★4.8(12)')
    expect(text(renderToStaticMarkup(<RatingSummary average={4.87} count={27} variant="reviews" />))).toBe('★4.9(27 reviews)')
    expect(text(renderToStaticMarkup(<RatingSummary average={5} count={1} variant="reviews" />))).toBe('★5.0(1 review)')
  })

  it('reads as one phrase for assistive tech', () => {
    const html = renderToStaticMarkup(<RatingSummary average={4.75} count={12} />)
    expect(html).toContain('<span class="sr-only">Rated 4.8 out of 5 from 12 reviews</span>')
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(3)
  })
})

describe('ListingCard rating row', () => {
  const listing = {
    id: 'l1', title: 'Denim bale', brand: 'Levi’s', price: 120, declared_grade: 'A' as const, status: 'Published' as const,
    supplier_display_name: 'Vault A', pieces_per_bale: 40, available_quantity: 3, created_at: '2026-01-01T00:00:00Z',
  }

  it('sits under the price, after the grade, supplier and price', () => {
    const html = renderToStaticMarkup(<ListingCard listing={listing as never} coverUrl={null} rating={{ average: 4.75, count: 12 }} />)
    const price = html.indexOf('£120.00')
    const rating = html.indexOf('Rated 4.8 out of 5 from 12 reviews')
    expect(price).toBeGreaterThan(html.indexOf('Vault A'))
    expect(rating).toBeGreaterThan(price)
  })

  it('no rating: no row at all (no zero, no empty stars)', () => {
    const html = renderToStaticMarkup(<ListingCard listing={listing as never} coverUrl={null} />)
    expect(html).not.toContain('★')
    expect(html).not.toContain('Rated')
  })
})

