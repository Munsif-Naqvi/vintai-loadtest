import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LISTING_CATEGORIES } from './create-listing'
import { parseListingSearchParams, type ListingSearchInput } from './search-listings'
import type { ListingSearchItem, ListingSearchResult } from '../types'

// searchListings is mocked so each test controls what search_listings()
// returned (or that it failed); everything above it runs for real.
const mocks = vi.hoisted(() => ({ searchListings: vi.fn() }))
vi.mock('../queries/search-listings', () => ({ searchListings: mocks.searchListings }))

import {
  getHomepageListingSections,
  CATEGORY_SECTION_LIMIT,
  HOMEPAGE_MOBILE_LIMIT,
  NEW_ARRIVALS_LIMIT,
  type HomepageListingSections as Sections,
} from '../queries/get-homepage-listing-sections'
import { HomepageListingSections } from '../components/homepage-listing-sections'
import { ListingGridSkeleton } from '../components/listing-grid-skeleton'
import { carouselPosition, firstVisibleIndex } from '../components/listing-carousel'

type Category = (typeof LISTING_CATEGORIES)[number]

function item(id: string, patch: Partial<ListingSearchItem> = {}): ListingSearchItem {
  return {
    id, title: `Listing ${id}`, brand: 'Levi’s', category: 'Jackets & Coats', price: 100,
    declared_grade: 'A', status: 'Published', available_quantity: 3, pieces_per_bale: 20,
    created_at: '2026-10-01T10:00:00+00:00', supplier_display_name: 'Vault A', match_tier: 0, relevance: 0,
    ...patch,
  }
}

const ok = (items: ListingSearchItem[], limit = 12): ListingSearchResult => ({
  ok: true,
  data: { items, total: items.length, limit, offset: 0, scope: 'direct', interpretation: null },
})
const failed: ListingSearchResult = { ok: false, error: 'unavailable' }

// Answers each call by what it asked for: New Arrivals (no category) or a
// category, mimicking search_listings()'s public eligibility (only
// Published/OutOfStock rows ever come back) and its limit.
type Row = ListingSearchItem & { status: ListingSearchItem['status'] | 'Draft' | 'Archived' }
function answerFrom(rows: Row[], overrides: { newArrivals?: ListingSearchResult; failing?: Category[] } = {}) {
  mocks.searchListings.mockImplementation(async (_: unknown, input: ListingSearchInput) => {
    if (input.category === null && overrides.newArrivals) return overrides.newArrivals
    if (input.category !== null && overrides.failing?.includes(input.category)) return failed
    const eligible = rows.filter(
      (row) =>
        (row.status === 'Published' || row.status === 'OutOfStock') &&
        (input.category === null || row.category === input.category)
    ) as ListingSearchItem[]
    return ok(eligible.slice(0, input.limit), input.limit)
  })
}

const client = {} as never
const categoryCalls = () =>
  mocks.searchListings.mock.calls.map(([, input]) => input as ListingSearchInput).filter((input) => input.category !== null)

beforeEach(() => {
  mocks.searchListings.mockReset()
})

describe('getHomepageListingSections: New Arrivals', () => {
  it('asks search_listings for the newest public listings, bounded to 12, with no filters', async () => {
    answerFrom([])
    await getHomepageListingSections(client)
    const [, input] = mocks.searchListings.mock.calls.find(([, input]) => input.category === null)!
    expect(input).toEqual({
      query: null, category: null, supplierId: null, brand: null, grade: null, minPrice: null, maxPrice: null, inStockOnly: false,
      sort: 'newest', limit: NEW_ARRIVALS_LIMIT, offset: 0, scope: 'direct',
    })
    expect(NEW_ARRIVALS_LIMIT).toBe(12)
  })

  it('keeps the database order (newest first) and never reshuffles it', async () => {
    const newestFirst = [item('n3'), item('n2'), item('n1')]
    answerFrom([], { newArrivals: ok(newestFirst) })
    const { newArrivals } = await getHomepageListingSections(client)
    expect(newArrivals!.listings.map((listing) => listing.id)).toEqual(['n3', 'n2', 'n1'])
  })

  it('shows fewer than 12 when fewer exist, and View All opens /listings sorted newest first', async () => {
    answerFrom([item('a'), item('b')])
    const { newArrivals } = await getHomepageListingSections(client)
    expect(newArrivals!.listings).toHaveLength(2)
    expect(newArrivals!.viewAllHref).toBe('/listings?sort=newest')
    // The URL /listings parses back to the same sort.
    expect(parseListingSearchParams({ sort: 'newest' }).sort).toBe('newest')
  })

  it('a failed query is null (an error), not an empty list', async () => {
    answerFrom([item('a')], { newArrivals: failed })
    const sections = await getHomepageListingSections(client)
    expect(sections.newArrivals).toBeNull()
    // Categories are independent of the New Arrivals failure.
    expect(sections.categories.map((section) => section.title)).toEqual(['Jackets & Coats'])
  })
})

describe('getHomepageListingSections: category sections', () => {
  it('queries every defined category exactly once, in parallel-safe bounded calls (1 + categories, no N+1)', async () => {
    answerFrom(Array.from({ length: 30 }, (_, index) => item(`x${index}`)))
    await getHomepageListingSections(client)
    expect(mocks.searchListings).toHaveBeenCalledTimes(1 + LISTING_CATEGORIES.length)
    expect(categoryCalls().map((input) => input.category)).toEqual([...LISTING_CATEGORIES])
    for (const input of categoryCalls()) {
      expect(input).toMatchObject({
        query: null, grade: null, minPrice: null, maxPrice: null, inStockOnly: false,
        sort: 'relevance', limit: CATEGORY_SECTION_LIMIT, offset: 0, scope: 'direct',
      })
    }
    expect(CATEGORY_SECTION_LIMIT).toBe(8)
  })

  it('shows only categories with listings, in LISTING_CATEGORIES order, whatever order results arrive in', async () => {
    // 'Others' and 'Shirts & T-Shirts' are first/last in the definitions;
    // the rows deliberately list them the other way round.
    answerFrom([
      item('o1', { category: 'Others' }),
      item('s1', { category: 'Shirts & T-Shirts' }),
      item('j1', { category: 'Jackets & Coats' }),
    ])
    const { categories, failedCategories } = await getHomepageListingSections(client)
    expect(categories.map((section) => section.title)).toEqual(['Shirts & T-Shirts', 'Jackets & Coats', 'Others'])
    expect(failedCategories).toEqual([])
  })

  it('uses the category values themselves as labels, and View All opens /listings filtered to that category', async () => {
    answerFrom(LISTING_CATEGORIES.map((category, index) => item(`c${index}`, { category })))
    const { categories } = await getHomepageListingSections(client)
    expect(categories.map((section) => section.title)).toEqual([...LISTING_CATEGORIES])
    for (const section of categories) {
      const href = section.viewAllHref
      expect(href.startsWith('/listings?category=')).toBe(true)
      const params = Object.fromEntries(new URL(href, 'https://vintai.test').searchParams)
      // Round-trips through the /listings parser to the same filter.
      expect(parseListingSearchParams(params).category).toBe(section.title)
    }
    expect(categories[0].viewAllHref).toBe('/listings?category=Shirts+%26+T-Shirts')
  })

  it('caps each category at 8 and shows fewer when fewer exist', async () => {
    answerFrom([
      ...Array.from({ length: 11 }, (_, index) => item(`j${index}`, { category: 'Jackets & Coats' })),
      item('s1', { category: 'Shorts' }),
    ])
    const { categories } = await getHomepageListingSections(client)
    expect(categories.find((section) => section.title === 'Jackets & Coats')!.listings).toHaveLength(8)
    expect(categories.find((section) => section.title === 'Shorts')!.listings).toHaveLength(1)
  })

  it('an empty category is hidden, and appears on the next fetch once its first listing is published', async () => {
    const rows: Row[] = [item('j1', { category: 'Jackets & Coats' })]
    answerFrom(rows)
    let { categories } = await getHomepageListingSections(client)
    expect(categories.map((section) => section.title)).not.toContain('Shorts')

    rows.push(item('s1', { category: 'Shorts' }))
    ;({ categories } = await getHomepageListingSections(client))
    expect(categories.map((section) => section.title)).toEqual(['Jackets & Coats', 'Shorts'])
  })

  it('Draft and Archived listings never make a section appear', async () => {
    answerFrom([
      { ...item('d1', { category: 'Shorts' }), status: 'Draft' },
      { ...item('a1', { category: 'Others' }), status: 'Archived' },
    ])
    const sections = await getHomepageListingSections(client)
    expect(sections.categories).toEqual([])
    expect(sections.newArrivals!.listings).toEqual([])
  })

  it('an OutOfStock-only category still shows (the public catalogue keeps sold-out listings, badged)', async () => {
    answerFrom([item('s1', { category: 'Shorts', status: 'OutOfStock', available_quantity: 0 })])
    const { categories } = await getHomepageListingSections(client)
    expect(categories.map((section) => section.title)).toEqual(['Shorts'])
  })

  it('a failed category query is reported as failed, never treated as empty', async () => {
    answerFrom([item('j1', { category: 'Jackets & Coats' }), item('s1', { category: 'Shorts' })], {
      failing: ['Shorts', 'Others'],
    })
    const { categories, failedCategories } = await getHomepageListingSections(client)
    expect(categories.map((section) => section.title)).toEqual(['Jackets & Coats'])
    expect(failedCategories).toEqual(['Shorts', 'Others'])
  })
})

function render(sections: Sections) {
  return renderToStaticMarkup(<HomepageListingSections sections={sections} coverUrlByListingId={new Map()} />)
}

const section = (title: string, count: number, href = '/listings?x') => ({
  title,
  viewAllHref: href,
  listings: Array.from({ length: count }, (_, index) => item(`${title}-${index}`)),
})

// The card wrappers of the carousel/grid, in order.
const cardWrappers = (html: string) => html.match(/<div class="w-\[44%\][^"]*">/g) ?? []

describe('HomepageListingSections: rendering', () => {
  it('mobile carousel vs desktop grid: one row that scrolls horizontally below sm, a grid from sm up', () => {
    const html = render({ newArrivals: section('New Arrivals', 3, '/listings?sort=newest'), categories: [], failedCategories: [] })
    expect(html).toContain('flex snap-x snap-proximity gap-3 overflow-x-auto')
    expect(html).toContain('sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:pb-0 lg:grid-cols-4')
    // Cards are fixed-width, non-shrinking slides on mobile, grid cells from sm.
    expect(cardWrappers(html)).toHaveLength(3)
    expect(cardWrappers(html)[0]).toContain('w-[44%] shrink-0 snap-start sm:w-auto')
  })

  it('New Arrivals: 12 cards render, only the first 5 are visible on mobile', () => {
    const html = render({ newArrivals: section('New Arrivals', 12), categories: [], failedCategories: [] })
    const wrappers = cardWrappers(html)
    expect(wrappers).toHaveLength(12)
    expect(wrappers.filter((wrapper) => !wrapper.includes('hidden sm:block'))).toHaveLength(HOMEPAGE_MOBILE_LIMIT)
    expect(wrappers.slice(0, 5).every((wrapper) => !wrapper.includes('hidden'))).toBe(true)
    expect(wrappers.slice(5).every((wrapper) => wrapper.includes('hidden sm:block'))).toBe(true)
  })

  it('category: 8 cards on desktop, 5 on mobile; fewer than 5 are all shown', () => {
    const html = render({
      newArrivals: section('New Arrivals', 0),
      categories: [section('Shorts', 8, '/listings?category=Shorts')],
      failedCategories: [],
    })
    const wrappers = cardWrappers(html)
    expect(wrappers).toHaveLength(8)
    expect(wrappers.filter((wrapper) => wrapper.includes('hidden sm:block'))).toHaveLength(3)

    const few = cardWrappers(render({ newArrivals: section('New Arrivals', 2), categories: [], failedCategories: [] }))
    expect(few.some((wrapper) => wrapper.includes('hidden'))).toBe(false)
  })

  it('View All links sit underneath each carousel/grid (after it, outside it), with the right URLs', () => {
    const html = render({
      newArrivals: section('New Arrivals', 2, '/listings?sort=newest'),
      categories: [section('Jackets & Coats', 2, '/listings?category=Jackets+%26+Coats')],
      failedCategories: [],
    })
    expect(html).toContain('href="/listings?sort=newest"')
    expect(html).toContain('href="/listings?category=Jackets+%26+Coats"')
    // Each link comes after its section's last card and before the next heading.
    const newArrivalsLink = html.indexOf('href="/listings?sort=newest"')
    expect(newArrivalsLink).toBeGreaterThan(html.lastIndexOf('New Arrivals-1'))
    expect(newArrivalsLink).toBeLessThan(html.indexOf('>Jackets &amp; Coats</h2>'))
    expect(html.indexOf('href="/listings?category=Jackets+%26+Coats"')).toBeGreaterThan(html.lastIndexOf('Jackets &amp; Coats-1'))
    expect(html).toContain('>View All New Arrivals</a>')
    expect(html).toContain('>View All Jackets &amp; Coats</a>')
  })

  it('renders category sections in the given order with their own headings', () => {
    const html = render({
      newArrivals: section('New Arrivals', 1),
      categories: [section('Shirts & T-Shirts', 1), section('Others', 1)],
      failedCategories: [],
    })
    expect(html.indexOf('>New Arrivals</h2>')).toBeLessThan(html.indexOf('>Shirts &amp; T-Shirts</h2>'))
    expect(html.indexOf('>Shirts &amp; T-Shirts</h2>')).toBeLessThan(html.indexOf('>Others</h2>'))
  })

  it('empty catalogue: New Arrivals shows the existing empty state, no category sections', () => {
    const html = render({ newArrivals: section('New Arrivals', 0), categories: [], failedCategories: [] })
    expect(html).toContain('Nothing published yet')
    expect(html.match(/<h2/g)).toHaveLength(1)
    expect(html).not.toContain('role="alert"')
  })

  it('New Arrivals query failure: an error message, not the empty-catalogue state', () => {
    const html = render({ newArrivals: null, categories: [], failedCategories: [] })
    expect(html).toContain('New arrivals couldn&#x27;t be loaded right now')
    expect(html).not.toContain('Nothing published yet')
    expect(html).toContain('href="/listings?sort=newest"')
  })

  it('category query failure: named in an error notice, not silently dropped', () => {
    const html = render({ newArrivals: section('New Arrivals', 1), categories: [], failedCategories: ['Shorts', 'Others'] })
    expect(html).toContain('role="alert"')
    expect(html).toContain('(Shorts, Others)')
  })

  it('loading skeleton mirrors the layout: a carousel of 5 on mobile, the grid from sm up', () => {
    const html = renderToStaticMarkup(<ListingGridSkeleton mobileCarouselLimit={HOMEPAGE_MOBILE_LIMIT} />)
    expect(html).toContain('flex gap-3 overflow-hidden sm:grid')
    expect(html.match(/hidden sm:flex/g)).toHaveLength(3)
    // The /listings skeleton is unchanged.
    expect(renderToStaticMarkup(<ListingGridSkeleton />)).toContain('grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4')
  })
})

describe('Mobile carousel controls and View All button', () => {
  const html = () =>
    render({ newArrivals: section('New Arrivals', 12, '/listings?sort=newest'), categories: [], failedCategories: [] })

  it('hides the scrollbar but keeps the row scrollable', () => {
    expect(html()).toContain('class="scrollbar-none relative flex snap-x snap-proximity gap-3 overflow-x-auto')
  })

  it('renders ‹ counter › in that order, centred, mobile only, under the row', () => {
    const out = html()
    const controls = out.match(/<div class="flex items-center justify-center gap-0.5 sm:hidden">.*?<\/div>/)![0]
    const prev = controls.indexOf('aria-label="Previous New Arrivals listing"')
    const counter = controls.indexOf('aria-live="polite"')
    const next = controls.indexOf('aria-label="Next New Arrivals listing"')
    expect(prev).toBeGreaterThan(-1)
    expect(counter).toBeGreaterThan(prev)
    expect(next).toBeGreaterThan(counter)
    expect(controls).toContain('‹')
    expect(controls).toContain('›')
    // After the last card, before the View All button.
    expect(out.indexOf(controls)).toBeGreaterThan(out.lastIndexOf('New Arrivals-11'))
    expect(out.indexOf(controls)).toBeLessThan(out.indexOf('>View All New Arrivals</a>'))
  })

  it('counter starts at 1 of the mobile card count (5 of 12 fetched); previous starts disabled', () => {
    const out = html()
    expect(out).toContain('<span class="sr-only">Showing listing </span>1<span aria-hidden="true"> / </span><span class="sr-only"> of </span>5</p>')
    expect(out).toMatch(/<button type="button" disabled="" aria-label="Previous New Arrivals listing"/)
    expect(out).toMatch(/<button type="button" aria-label="Next New Arrivals listing"/)
  })

  it('no controls for a single card', () => {
    const out = render({ newArrivals: section('New Arrivals', 1), categories: [], failedCategories: [] })
    expect(out).not.toContain('Previous New Arrivals listing')
  })

  it('View All is the black (ink) button: full width on phones, centred from sm up', () => {
    const link = html().match(/<a [^>]*href="\/listings\?sort=newest">View All New Arrivals<\/a>/)![0]
    expect(link).toContain('bg-foreground text-background')
    expect(link).toContain('w-full sm:w-auto sm:self-center')
    expect(link).toContain('h-12')
  })

  it('position = the first card more than half in view, 1-based', () => {
    const lefts = [0, 160, 320, 480, 640] // 148px cards + 12px gap
    expect(firstVisibleIndex(lefts, 148, 0)).toBe(1)
    expect(firstVisibleIndex(lefts, 148, 73)).toBe(1)
    expect(firstVisibleIndex(lefts, 148, 75)).toBe(2)
    expect(firstVisibleIndex(lefts, 148, 160)).toBe(2)
    expect(firstVisibleIndex(lefts, 148, 480)).toBe(4)
    expect(firstVisibleIndex(lefts, 148, 10_000)).toBe(5)
  })

  it('counter reaches total / total at the end of the row; a row that fits stays at 1', () => {
    // 5 cards (148px + 12px gap) in a 343px row: max scroll is 460.
    const lefts = [0, 160, 320, 480, 640]
    expect(carouselPosition(lefts, 148, 0, 460)).toEqual({ index: 1, atStart: true, atEnd: false })
    expect(carouselPosition(lefts, 148, 320, 460)).toEqual({ index: 3, atStart: false, atEnd: false })
    expect(carouselPosition(lefts, 148, 460, 460)).toEqual({ index: 5, atStart: false, atEnd: true })
    expect(carouselPosition(lefts, 148, 459, 460).index).toBe(5) // sub-pixel short of the end
    // Two cards that fit: no scrolling, so 1 / 2 with both arrows disabled.
    expect(carouselPosition([0, 160], 148, 0, 0)).toEqual({ index: 1, atStart: true, atEnd: true })
  })
})

describe('homepage card ratings', () => {
  it('each section card shows its own listing rating; unrated cards show none', () => {
    const html = renderToStaticMarkup(
      <HomepageListingSections
        sections={{ newArrivals: section('New Arrivals', 2), categories: [section('Shorts', 1)], failedCategories: [] }}
        coverUrlByListingId={new Map()}
        ratingByListingId={new Map([['New Arrivals-0', { average: 4.95, count: 3 }], ['Shorts-0', { average: 2, count: 1 }]])}
      />
    )
    expect(html).toContain('Rated 5.0 out of 5 from 3 reviews')
    expect(html).toContain('Rated 2.0 out of 5 from 1 review')
    expect(html.match(/Rated /g)).toHaveLength(2)
  })
})

