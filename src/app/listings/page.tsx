import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import {
  buildSearchHref,
  parseListingSearchParams,
  type RawSearchParams,
} from '@/features/listings/validation/search-listings'
import { parseSimilarModeParams, type SimilarModeParams } from '@/features/listings/validation/similar-listings'
import { SimilarResults } from '@/features/listings/components/similar-results'
import {
  getCachedAvailableCuratedBrands,
  getCachedListingCoversByIds,
  getCachedSearchPageData,
  getCachedSimilarPageData,
} from '@/features/listings/queries/cached'
import { getCachedListingRatings } from '@/features/reviews/queries/cached'
import { ListingSearchBox } from '@/features/listings/components/listing-search-box'
import { SearchFilterChips } from '@/features/listings/components/search-filter-chips'
import { SearchResults } from '@/features/listings/components/search-results'
import { getCachedPublicSupplierById } from '@/features/suppliers/queries/cached'
import { getCachedLiveListingIds } from '@/features/live-sessions/queries/cached'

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

// The public catalogue and the only search results page. All state lives in
// the URL, so searches can be refreshed, shared and revisited. Browsing and
// searching both use search_listings (same eligibility, sorting and stable
// pagination). ?similar_to=<id> switches to renderSimilarMode.
export default async function ListingsPage({ searchParams }: ListingsPageProps) {
  const raw = await searchParams
  const supabase = await createClient()

  const similarMode = parseSimilarModeParams(raw)
  if (similarMode) {
    return renderSimilarMode(supabase, similarMode, raw)
  }

  const { page, ...input } = parseListingSearchParams(raw)

  // The supplier name labels the ?supplier= chip (generic label if
  // unresolved). Brands and live ids are optional extras; a failure just
  // omits them.
  const [view, supplierLookup, brandsResult, liveListingIds] = await Promise.all([
    getCachedSearchPageData(input),
    input.supplierId ? getCachedPublicSupplierById(input.supplierId) : Promise.resolve(null),
    getCachedAvailableCuratedBrands(),
    getCachedLiveListingIds(),
  ])
  const supplierName = supplierLookup?.ok ? (supplierLookup.supplier?.display_name ?? null) : null

  // Covers and ratings only for the shown listings, one batched read each.
  const shown =
    view.kind === 'results' || view.kind === 'alternatives'
      ? view.page.items
      : view.kind === 'no_matches'
        ? view.fallback
        : []
  const shownIds = shown.map((listing) => listing.id)
  const [covers, ratingByListingId] = await Promise.all([
    getCachedListingCoversByIds(shownIds),
    getCachedListingRatings(shownIds),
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

// Listings ranked by similar_listings() for one reference listing. Never
// falls back to keyword search; one fixed ranking, so any query, filter or
// sort in the URL is ignored (and the page links to that search instead).
async function renderSimilarMode(supabase: SupabaseClient, params: SimilarModeParams, raw: RawSearchParams) {
  const [view, liveListingIds] = await Promise.all([getCachedSimilarPageData(params), getCachedLiveListingIds()])

  const shown = view.kind === 'results' ? view.page.items : []
  const shownIds = shown.map((listing) => listing.id)
  const [covers, ratingByListingId] = await Promise.all([
    getCachedListingCoversByIds(shownIds),
    getCachedListingRatings(shownIds),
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
