import { createClient } from '@/lib/supabase/server'
import { parseListingSearchParams, type RawSearchParams } from '@/features/listings/validation/search-listings'
import { getSearchPageData } from '@/features/listings/queries/get-search-page-data'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { ListingSearchBox } from '@/features/listings/components/listing-search-box'
import { SearchFilterChips } from '@/features/listings/components/search-filter-chips'
import { SearchResults } from '@/features/listings/components/search-results'
import { getPublicSupplierById } from '@/features/suppliers/queries/search-suppliers'
import { getPublicBrands } from '@/features/listings/queries/get-public-brands'
import { getLiveListingIds } from '@/features/live-sessions/queries/get-live-listings'

const STORAGE_BUCKET = 'listing-media'

interface ListingsPageProps {
  searchParams: Promise<RawSearchParams>
}

// The public catalogue and the one search results page. All state (query,
// filters, sort, page) lives in the URL (e.g. /listings?q=levis&grade=A),
// so a search can be refreshed, shared and navigated back to.
//
// Browsing (no query) and searching both go through public.search_listings
// via getSearchPageData, so they share eligibility (Published/OutOfStock
// only, whatever the visitor's role), sorting and stable pagination.
// Doesn't depend on the current user beyond RLS.
export default async function ListingsPage({ searchParams }: ListingsPageProps) {
  const { page, ...input } = parseListingSearchParams(await searchParams)
  const supabase = await createClient()

  // ?supplier= (a supplier profile's View All): the supplier's public name
  // labels the filter chip. If it can't be resolved the filter still
  // applies, under a generic label.
  // Brands feed the Brand chip; live ids the "Live now" flags. Both are
  // optional extras: a failure just leaves them out.
  const [view, supplierLookup, brandsResult, liveListingIds] = await Promise.all([
    getSearchPageData(supabase, input),
    input.supplierId ? getPublicSupplierById(supabase, input.supplierId) : Promise.resolve(null),
    getPublicBrands(supabase, 30),
    getLiveListingIds(supabase),
  ])
  const supplierName = supplierLookup?.ok ? (supplierLookup.supplier?.display_name ?? null) : null

  // Covers only for the listings actually shown (results or fallback).
  const shown =
    view.kind === 'results' || view.kind === 'alternatives'
      ? view.page.items
      : view.kind === 'no_matches'
        ? view.fallback
        : []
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

  const { query, ...baseState } = input

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Listings</h1>
        <p className="text-muted-foreground">Every published item across VintAI&apos;s suppliers.</p>
      </div>
      {/* Keyed by query so a back/forward navigation resets the input to the URL. */}
      <ListingSearchBox key={query ?? ''} baseState={baseState} initialQuery={query} />
      <SearchFilterChips state={input} supplierName={supplierName} brands={brandsResult.ok ? brandsResult.brands : []} />
      <SearchResults
        view={view}
        state={input}
        page={page}
        coverUrlByListingId={coverUrlByListingId}
        liveListingIds={liveListingIds}
      />
    </div>
  )
}
