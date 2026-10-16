import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { searchListings } from '@/features/listings/queries/search-listings'
import { suggestQuerySchema, toSuggestInput } from '@/features/listings/validation/search-listings'
import type { ListingSuggestion } from '@/features/listings/types'

// Autocomplete suggestions for the shared listing search box.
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
  const result = await searchListings(supabase, toSuggestInput(parsed.data))

  if (!result.ok) {
    // Generic error only; searchListings has already logged the details.
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: NO_STORE })
  }

  const suggestions: ListingSuggestion[] = result.data.items.map((item) => ({
    id: item.id,
    title: item.title,
    brand: item.brand,
    category: item.category,
    price: item.price,
    status: item.status,
  }))

  return NextResponse.json({ suggestions }, { headers: NO_STORE })
}
