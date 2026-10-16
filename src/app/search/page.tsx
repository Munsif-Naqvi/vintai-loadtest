import { createClient } from '@/lib/supabase/server'
import { parseListingSearchParams, type RawSearchParams } from '@/features/listings/validation/search-listings'
import { getSearchPageData } from '@/features/listings/queries/get-search-page-data'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { SearchForm } from '@/features/listings/components/search-form'
import { SearchResults } from '@/features/listings/components/search-results'

const STORAGE_BUCKET = 'listing-media'

interface SearchPageProps {
  searchParams: Promise<RawSearchParams>
}

// Public listing search. All state (query, filters, sort, page) lives in
// the URL, so a search can be refreshed, shared and navigated back to.
// Matching, ranking and public-only eligibility are the database's
// (public.search_listings); getSearchPageData decides which state to show.
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { page, ...input } = parseListingSearchParams(await searchParams)
  const supabase = await createClient()

  const view = await getSearchPageData(supabase, input)

  // Covers only for the listings actually shown (results or fallback).
  const shown = view.kind === 'results' ? view.page.items : view.kind === 'no_matches' ? view.fallback : []
  const covers = await getListingCoversByIds(
    supabase,
    shown.map((listing) => listing.id)
  )
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-bold">Search listings</h1>
      <SearchForm state={input} />
      <SearchResults view={view} state={input} page={page} coverUrlByListingId={coverUrlByListingId} />
    </div>
  )
}
