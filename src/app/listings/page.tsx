import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import {
  buildSearchHref,
  parseListingSearchParams,
  type RawSearchParams,
} from '@/features/listings/validation/search-listings'
import { parseSimilarModeParams, type SimilarModeParams } from '@/features/listings/validation/similar-listings'
import { getSimilarPageData } from '@/features/listings/queries/get-similar-page-data'
import { SimilarResults } from '@/features/listings/components/similar-results'
import { getSearchPageData } from '@/features/listings/queries/get-search-page-data'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { getListingRatings } from '@/features/reviews/queries/get-reviews'
import { ListingSearchBox } from '@/features/listings/components/listing-search-box'
import { SearchFilterChips } from '@/features/listings/components/search-filter-chips'
import { SearchResults } from '@/features/listings/components/search-results'
import { getPublicSupplierById } from '@/features/suppliers/queries/search-suppliers'
import { getAvailableCuratedBrands } from '@/features/listings/queries/get-available-curated-brands'
import { getLiveListingIds } from '@/features/live-sessions/queries/get-live-listings'

const STORAGE_BUCKET = 'listing-media'

function coverUrls(supabase: SupabaseClient, covers: { listing_id: string; storage_path: string }[]) {
  return new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )
}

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
//
// ?similar_to=<listingId> (a listing page's "Similar items" View All)
// switches to similarity mode: see renderSimilarMode.
export default async function ListingsPage({ searchParams }: ListingsPageProps) {
  const raw = await searchParams
  const supabase = await createClient()

  const similarMode = parseSimilarModeParams(raw)
  if (similarMode) {
    return renderSimilarMode(supabase, similarMode, raw)
  }

  const { page, ...input } = parseListingSearchParams(raw)

  // ?supplier= (a supplier profile's View All): the supplier's public name
  // labels the filter chip. If it can't be resolved the filter still
  // applies, under a generic label.
  // Brands feed the Brand chip; live ids the "Live now" flags. Both are
  // optional extras: a failure just leaves them out.
  const [view, supplierLookup, brandsResult, liveListingIds] = await Promise.all([
    getSearchPageData(supabase, input),
    input.supplierId ? getPublicSupplierById(supabase, input.supplierId) : Promise.resolve(null),
    getAvailableCuratedBrands(supabase),
    getLiveListingIds(supabase),
  ])
  const supplierName = supplierLookup?.ok ? (supplierLookup.supplier?.display_name ?? null) : null

  // Covers and card ratings only for the listings actually shown
  // (results or fallback), one batched read each.
  const shown =
    view.kind === 'results' || view.kind === 'alternatives'
      ? view.page.items
      : view.kind === 'no_matches'
        ? view.fallback
        : []
  const shownIds = shown.map((listing) => listing.id)
  const [covers, ratingByListingId] = await Promise.all([
    getListingCoversByIds(supabase, shownIds),
    getListingRatings(supabase, shownIds),
  ])
  const coverUrlByListingId = coverUrls(supabase, covers)

  const { query, ...baseState } = input

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Listings</h1>
        <p className="text-muted-foreground">Every published item across VintAI&apos;s suppliers.</p>
      </div>
      {/* Keyed by query so a back/forward navigation resets the input to the URL. */}
      <ListingSearchBox key={query ?? ''} baseState={baseState} initialQuery={query} />
      <SearchFilterChips state={input} supplierName={supplierName} brands={brandsResult.ok ? brandsResult.brands.map(({ slug, name }) => ({ slug, name })) : []} />
      <SearchResults
        view={view}
        state={input}
        page={page}
        coverUrlByListingId={coverUrlByListingId}
        liveListingIds={liveListingIds}
        ratingByListingId={ratingByListingId}
      />
    </div>
  )
}

// Similarity mode: the listings most similar to one reference listing,
// ranked by public.similar_listings(), paginated like search. It never
// falls back to keyword search or plain browsing (an unknown reference
// says so). It is one fixed ranking, so a keyword, filter or sort in the
// same URL is ignored, and the page says so and links to that search
// instead. Searching from the box leaves the mode (its URL has no
// similar_to).
async function renderSimilarMode(supabase: SupabaseClient, params: SimilarModeParams, raw: RawSearchParams) {
  const [view, liveListingIds] = await Promise.all([getSimilarPageData(supabase, params), getLiveListingIds(supabase)])

  const shown = view.kind === 'results' ? view.page.items : []
  const shownIds = shown.map((listing) => listing.id)
  const [covers, ratingByListingId] = await Promise.all([
    getListingCoversByIds(supabase, shownIds),
    getListingRatings(supabase, shownIds),
  ])
  const reference = 'reference' in view ? view.reference : null

  // The ignored search state, as its own /listings URL (back to page one).
  const ignoredSearchHref = buildSearchHref(parseListingSearchParams(raw))

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Similar items</h1>
        <p className="text-muted-foreground">
          {reference ? (
            <>
              Listings like{' '}
              <Link href={`/listings/${reference.id}`} className="text-foreground font-semibold underline-offset-4 hover:underline">
                “{reference.title}”
              </Link>{' '}
              from across VintAI&apos;s suppliers.
            </>
          ) : (
            'Listings similar to another listing on VintAI.'
          )}
        </p>
      </div>
      <ListingSearchBox />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <Link href="/listings" className="text-muted-foreground hover:text-foreground font-semibold">
          ← All listings
        </Link>
        {params.ignoredParams.length > 0 && (
          <p className="text-muted-foreground" role="note">
            Search terms, filters and sorting don&apos;t apply to similar items.{' '}
            <Link href={ignoredSearchHref} className="text-foreground font-semibold underline underline-offset-4">
              Search with them instead
            </Link>
          </p>
        )}
      </div>
      <SimilarResults
        view={view}
        listingId={params.listingId}
        page={params.page}
        coverUrlByListingId={coverUrls(supabase, covers)}
        liveListingIds={liveListingIds}
        ratingByListingId={ratingByListingId}
      />
    </div>
  )
}
