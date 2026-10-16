import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '../../../lib/supabase/server'
import { createListingSchema, LISTING_GRADES } from './create-listing'
import { createListing } from '../actions/create-listing'
import { updateListing } from '../actions/update-listing'
import { getPublishedListings } from '../queries/get-published-listings'
import { ListingCard } from '../components/listing-card'
import type { PublicListing } from '../types'
import { gradingResponseSchema } from '../../../features/grading-jobs/validation/grading-response'

// Grade C domain support (2026-10-08): declared_grade widened from A/B
// to A/B/C. AI grading moved to A/B/C in prompt v2.

const validInput = {
  title: 'Denim Bale',
  description: '',
  brand: "Levi's",
  category: 'Others',
  pieces_per_bale: '50',
  price: '250',
  available_quantity: '5',
}

function makeFormData(overrides: Record<string, string> = {}) {
  const formData = new FormData()
  for (const [key, value] of Object.entries({ ...validInput, declared_grade: 'A', ...overrides })) {
    formData.set(key, value)
  }
  return formData
}

beforeEach(() => {
  vi.mocked(createClient).mockReset()
})

describe('declared_grade validation', () => {
  it('supported grades are exactly A, B, C', () => {
    expect(LISTING_GRADES).toEqual(['A', 'B', 'C'])
  })

  it.each(['A', 'B', 'C'])('accepts declared grade %s', (grade) => {
    const parsed = createListingSchema.safeParse({ ...validInput, declared_grade: grade })
    expect(parsed.success).toBe(true)
    expect(parsed.success && parsed.data.declared_grade).toBe(grade)
  })

  it.each(['D', 'c', '', null])('rejects declared grade %s', (grade) => {
    const parsed = createListingSchema.safeParse({ ...validInput, declared_grade: grade })
    expect(parsed.success).toBe(false)
  })
})

describe('createListing — supplier-declared grade persistence', () => {
  it.each(['A', 'B', 'C'])('inserts declared_grade %s as submitted', async (grade) => {
    const insertSpy = vi.fn().mockReturnValue({
      select: () => ({ single: () => Promise.resolve({ data: { id: 'listing-1' }, error: null }) }),
    })
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) },
      from: vi.fn(() => ({ insert: insertSpy })),
    } as any)

    const result = await createListing(null, makeFormData({ declared_grade: grade }))

    expect(result).toEqual({ success: true, listingId: 'listing-1', status: 'Draft' })
    expect(insertSpy.mock.calls[0][0].declared_grade).toBe(grade)
  })
})

describe('updateListing — supplier-declared grade edit', () => {
  it.each(['A', 'B', 'C'])('updates declared_grade to %s', async (grade) => {
    const updateCall = vi.fn()
    const selectChain: any = {
      eq: () => selectChain,
      single: () => Promise.resolve({ data: { status: 'Published' }, error: null }),
    }
    const updateChain: any = {
      eq: () => updateChain,
      select: () => Promise.resolve({ data: [{ id: 'listing-1' }], error: null }),
    }
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'supplier-1' } } }) },
      from: vi.fn(() => ({
        select: () => selectChain,
        update: (payload: unknown) => {
          updateCall(payload)
          return updateChain
        },
      })),
    } as any)

    await expect(
      updateListing('listing-1', null, makeFormData({ declared_grade: grade }))
    ).rejects.toThrow('NEXT_REDIRECT')

    expect(updateCall.mock.calls[0][0].declared_grade).toBe(grade)
  })
})

describe('getPublishedListings — retrieves Grade C', () => {
  it('returns a Grade C row unchanged alongside A/B rows', async () => {
    const rows = (['A', 'B', 'C'] as const).map((grade) => ({
      id: `listing-${grade}`,
      declared_grade: grade,
      users: { display_name: 'Supplier' },
    }))
    const orderSpy = vi.fn().mockResolvedValue({ data: rows, error: null })
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ in: vi.fn().mockReturnValue({ order: orderSpy }) }),
      }),
    } as any

    const listings = await getPublishedListings(supabase)

    expect(listings.map((listing) => listing.declared_grade)).toEqual(['A', 'B', 'C'])
  })
})

describe('ListingCard — declared grade badge', () => {
  function render(grade: PublicListing['declared_grade']) {
    const listing: PublicListing = {
      id: 'listing-1',
      title: 'Denim Bale',
      description: null,
      brand: "Levi's",
      category: 'Others',
      pieces_per_bale: 50,
      price: 250,
      available_quantity: 5,
      declared_grade: grade,
      status: 'Published',
      created_at: '2026-10-08T00:00:00Z',
      supplier_display_name: null,
    }
    return renderToStaticMarkup(<ListingCard listing={listing} coverUrl={null} />)
  }

  function badge(html: string) {
    return html.match(/<span data-slot="badge" class="([^"]*)"[^>]*>([^<]*)<\/span>/)
  }

  // A gold (value), B forest, C neutral outline.
  it.each([
    ['A', 'text-gold-ink'],
    ['B', 'text-success'],
    ['C', 'border-border'],
  ] as const)('renders grade %s with its tone', (grade, toneClass) => {
    const match = badge(render(grade))
    expect(match?.[2]).toBe(grade)
    expect(match?.[1]).toContain(toneClass)
  })
})

describe('AI grading contract — accepts the same A/B/C grades as declared_grade', () => {
  const base = {
    assessment_status: 'assessable',
    confidence: 0.9,
    assessment: 'Clean.',
    defects_found: [],
    uncertainty_reason: null,
  }

  // Grade B/C responses must list at least one defect (prompt v2).
  const defect = { type: 'stain', location: 'front', description: 'Fixture.', severity: 'minor' }

  it.each([
    ['A', []],
    ['B', [defect]],
    ['C', [defect]],
  ])('accepts AI observed_grade %s', (grade, defects) => {
    expect(
      gradingResponseSchema.safeParse({ ...base, observed_grade: grade, defects_found: defects }).success
    ).toBe(true)
  })
})
