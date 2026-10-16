import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const mocks = vi.hoisted(() => ({ search: vi.fn(), covers: vi.fn(), profile: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}))
vi.mock('@/features/auth/server/get-current-user-profile', () => ({ getCurrentUserProfile: mocks.profile }))
vi.mock('@/features/listings/queries/get-listing-covers-by-ids', () => ({ getListingCoversByIds: mocks.covers }))
vi.mock('../queries/search-reseller-orders', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  searchResellerOrders: mocks.search,
}))

import {
  buildResellerOrdersHref,
  hasActiveResellerOrderFilters,
  parseResellerOrderFilters,
  type ResellerOrderFilters as Filters,
} from './reseller-order-filters'
import { ResellerOrderFilters } from '../components/reseller-order-filters'
import { ResellerOrderList } from '../components/reseller-order-list'
import ResellerOrdersPage from '@/app/reseller/orders/page'
import type { Order } from '../types'

const { searchResellerOrders } = await vi.importActual<typeof import('../queries/search-reseller-orders')>(
  '../queries/search-reseller-orders'
)

const NONE: Filters = { status: null, query: null }

function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: [string, ...unknown[]][] = []
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'in', 'or', 'order']) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return chain
    }
  }
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return {
    client: { from: (table: string) => (calls.push(['from', table]), chain) } as never,
    calls,
  }
}

const order = (id: string, patch: Partial<Order> = {}): Order => ({
  id, order_number: `VNT-${id}`, listing_id: `listing-${id}`, buyer_id: 'reseller-1', quantity: 1, unit_price: 100,
  total_price: 100, listing_title: `Bale ${id}`, status: 'Paid', stripe_payment_intent_id: 'pi', created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z', recipient_name: null, phone: null, address: null, address_line_2: null,
  city: null, postcode: null, country: null, address_recognized: null,
  ...patch,
} as Order)

describe('parseResellerOrderFilters', () => {
  it('reads every status, including Pending Payment and Payment Failed', () => {
    expect(parseResellerOrderFilters({ status: 'pending' }).status).toBe('Pending')
    expect(parseResellerOrderFilters({ status: 'paid' }).status).toBe('Paid')
    expect(parseResellerOrderFilters({ status: 'shipped' }).status).toBe('Shipped')
    expect(parseResellerOrderFilters({ status: 'completed' }).status).toBe('Completed')
    expect(parseResellerOrderFilters({ status: 'payment_failed' }).status).toBe('Payment Failed')
  })

  it('reads and normalizes the search, and combines it with a status', () => {
    expect(parseResellerOrderFilters({ status: 'shipped', q: '  vnt-1042 ' })).toEqual({ status: 'Shipped', query: 'vnt-1042' })
  })

  it('ignores unknown values and empty searches', () => {
    expect(parseResellerOrderFilters({ status: 'Cancelled', q: '  ' })).toEqual(NONE)
  })

  it('round-trips through the URL; no filters is the plain page', () => {
    expect(buildResellerOrdersHref({})).toBe('/reseller/orders')
    const filters: Filters = { status: 'Payment Failed', query: 'denim, (mixed)' }
    const href = buildResellerOrdersHref(filters)
    expect(href).toBe('/reseller/orders?status=payment_failed&q=denim%2C+%28mixed%29')
    expect(parseResellerOrderFilters(Object.fromEntries(new URL(href, 'https://x.test').searchParams))).toEqual(filters)
    expect(hasActiveResellerOrderFilters(filters)).toBe(true)
    expect(hasActiveResellerOrderFilters(NONE)).toBe(false)
  })
})

describe('searchResellerOrders', () => {
  it("always scopes to the reseller's own orders and, unfiltered, includes every status", async () => {
    const rows = [order('1', { status: 'Payment Failed' }), order('2', { status: 'Pending' })]
    const { client, calls } = fakeClient({ data: rows, error: null })
    expect(await searchResellerOrders(client, 'reseller-1', NONE)).toEqual({ ok: true, orders: rows })
    expect(calls).toContainEqual(['from', 'orders'])
    expect(calls.filter(([method]) => method === 'eq')).toEqual([['eq', 'buyer_id', 'reseller-1']])
    expect(calls.some(([method]) => method === 'in')).toBe(false) // no status allow-list
    expect(calls.at(-1)).toEqual(['order', 'created_at', { ascending: false }])
  })

  it('status filter, including Payment Failed', async () => {
    const { client, calls } = fakeClient({ data: [], error: null })
    await searchResellerOrders(client, 'reseller-1', { status: 'Payment Failed', query: null })
    expect(calls).toContainEqual(['eq', 'status', 'Payment Failed'])
  })

  it('search matches order number or listing title, with user text quoted and escaped', async () => {
    const { client, calls } = fakeClient({ data: [], error: null })
    await searchResellerOrders(client, 'reseller-1', { status: null, query: 'a,b "c" 50%' })
    expect(calls).toContainEqual([
      'or',
      'order_number.ilike."%a,b \\"c\\" 50\\\\%%",listing_title.ilike."%a,b \\"c\\" 50\\\\%%"',
    ])
  })

  it('combines status and search, still scoped to the buyer', async () => {
    const { client, calls } = fakeClient({ data: [], error: null })
    await searchResellerOrders(client, 'reseller-7', { status: 'Shipped', query: '1042' })
    expect(calls).toEqual(
      expect.arrayContaining([
        ['eq', 'buyer_id', 'reseller-7'],
        ['eq', 'status', 'Shipped'],
        ['or', 'order_number.ilike."%1042%",listing_title.ilike."%1042%"'],
      ])
    )
  })

  it('a failed query is ok:false, never an empty list', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'boom' } })
    expect(await searchResellerOrders(client, 'reseller-1', NONE)).toEqual({ ok: false })
  })
})

describe('ResellerOrderFilters', () => {
  const render = (filters: Filters = NONE) => renderToStaticMarkup(<ResellerOrderFilters filters={filters} />)

  it('offers All plus every status, labelled as on the status pills', () => {
    const html = render()
    for (const label of ['All', 'Pending Payment', 'Paid', 'Shipped', 'Completed', 'Payment Failed']) {
      expect(html).toContain(`>${label}</a>`)
    }
    expect(html).not.toContain('Clear filters')
    expect(html).not.toContain('<select') // no category for orders
  })

  it('status links keep the search; the search form keeps the status; reset clears both', () => {
    const html = render({ status: 'Payment Failed', query: 'denim' })
    expect(html).toContain('href="/reseller/orders?status=paid&amp;q=denim"')
    expect(html).toContain('href="/reseller/orders?q=denim"') // All
    expect(html).toContain('<input type="hidden" name="status" value="payment_failed"/>')
    expect(html).toMatch(/aria-current="true"[^>]*>Payment Failed</)
    expect(html).toContain('href="/reseller/orders"')
    expect(html).toContain('Clear filters')
  })
})

describe('ResellerOrderList', () => {
  it('no orders and no filters: the original first-order empty state', () => {
    const html = renderToStaticMarkup(<ResellerOrderList orders={[]} coverUrlByListingId={new Map()} />)
    expect(html).toContain('You haven&#x27;t placed any orders yet')
  })

  it('filters with no matches: a filtered empty state with a reset link', () => {
    const html = renderToStaticMarkup(
      <ResellerOrderList orders={[]} coverUrlByListingId={new Map()} filtersActive resetHref="/reseller/orders" />
    )
    expect(html).toContain('No orders match these filters')
    expect(html).toContain('href="/reseller/orders"')
    expect(html).not.toContain('placed any orders yet')
  })
})

describe('/reseller/orders page', () => {
  beforeEach(() => {
    mocks.search.mockReset()
    mocks.covers.mockReset().mockResolvedValue([])
    mocks.profile.mockReset().mockResolvedValue({ id: 'reseller-1', role: 'reseller' })
  })

  const render = async (params: Record<string, string>) =>
    renderToStaticMarkup(await ResellerOrdersPage({ searchParams: Promise.resolve(params) }))

  it("queries only the signed-in reseller's orders, with the URL's filters", async () => {
    mocks.search.mockResolvedValue({ ok: true, orders: [order('1042', { status: 'Shipped' })] })
    const html = await render({ status: 'shipped', q: '1042' })
    expect(mocks.search).toHaveBeenCalledWith(expect.anything(), 'reseller-1', { status: 'Shipped', query: '1042' })
    expect(html).toContain('VNT-1042')
    expect(html).toContain('1 order matches your filters')
  })

  it('shows Payment Failed (and Pending) orders, each linking to its detail page', async () => {
    mocks.search.mockResolvedValue({
      ok: true,
      orders: [order('7', { status: 'Payment Failed' }), order('8', { status: 'Pending' })],
    })
    const html = await render({})
    expect(mocks.search).toHaveBeenCalledWith(expect.anything(), 'reseller-1', NONE)
    expect(html).toContain('>Payment Failed</span>')
    expect(html).toContain('>Pending Payment</span>')
    expect(html).toContain('href="/reseller/orders/7"')
  })

  it('a failed query throws to the error boundary instead of showing an empty state', async () => {
    mocks.search.mockResolvedValue({ ok: false })
    await expect(render({ status: 'paid' })).rejects.toThrow('Your orders could not be loaded.')
  })
})
