import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { searchListings } from '@/features/listings/queries/search-listings'
import { suggestQuerySchema, toSuggestInput } from '@/features/listings/validation/search-listings'
import type { ListingSearchItem, ListingSuggestion, ListingSuggestionsResponse } from '@/features/listings/types'

// Autocomplete suggestions for the shared listing search box.
//
// Direct suggestions satisfy the whole query (a named brand must be the
// listing's brand). Only when there are none does it return alternatives
// (e.g. other brands' hoodies for "puma hoodies"), flagged with
// scope: 'alternatives' so the box labels them; the two are never mixed.
// This is the same decision the /listings page makes.
//
// Same matching as the results page: the shared searchListings() module
// and public.search_listings(), with the autocomplete input (relevance,
// no filters, 5 results). It runs on the request's own Supabase client
// (anon or the signed-in user, never the service role), and the database
// function only ever returns Published/OutOfStock listings, so Draft and
// Archived listings can't appear whatever the caller's role.
//
// A Route Handler rather than a Server Action: suggestions are reads that
// fire while typing, and Server Actions on a page run one at a time; a GET
// request can also be aborted by the client when it goes stale.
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

  // No direct matches: offer alternatives. A failure here only means no
  // alternatives; the (successful, empty) direct result still stands.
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
