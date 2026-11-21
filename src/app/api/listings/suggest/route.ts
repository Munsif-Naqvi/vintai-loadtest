import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { searchListings } from '@/features/listings/queries/search-listings'
import { suggestQuerySchema, toSuggestInput } from '@/features/listings/validation/search-listings'
import type { ListingSearchItem, ListingSuggestion, ListingSuggestionsResponse } from '@/features/listings/types'

// Autocomplete for the listing search box. Same matching and decision as
// /listings: direct matches, or (only if none) alternatives flagged
// scope: 'alternatives'; never mixed. Uses the request's own client, and
// search_listings() only returns Published/OutOfStock listings.
// A Route Handler, not a Server Action: those run one at a time per page,
// and a GET can be aborted when it goes stale.
const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  const parsed = suggestQuerySchema.safeParse(new URL(request.url).searchParams.get('q'))
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_query' }, { status: 400, headers: NO_STORE })
  }

  const supabase = await createClient()
  const input = toSuggestInput(parsed.data)
  const direct = await searchListings(supabase, input)

  if (!direct.ok) {
    // Generic error only; searchListings has already logged the details.
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: NO_STORE })
  }

  if (direct.data.total > 0) {
    return respond(direct.data.items, 'direct', direct.data.interpretation)
  }

  // A failure here only means no alternatives; the empty direct result stands.
  const alternatives = await searchListings(supabase, { ...input, scope: 'alternatives' })
  if (alternatives.ok && alternatives.data.items.length > 0) {
    return respond(alternatives.data.items, 'alternatives', alternatives.data.interpretation)
  }
  return respond([], 'direct', direct.data.interpretation)
}

function respond(
  items: ListingSearchItem[],
  scope: ListingSuggestionsResponse['scope'],
  interpretation: ListingSuggestionsResponse['interpretation']
) {
  const suggestions: ListingSuggestion[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    brand: item.brand,
    category: item.category,
    price: item.price,
    status: item.status,
  }))
  const body: ListingSuggestionsResponse = { suggestions, scope, interpretation }
  return NextResponse.json(body, { headers: NO_STORE })
}
