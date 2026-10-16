import { redirect } from 'next/navigation'
import {
  buildSearchHref,
  parseListingSearchParams,
  type RawSearchParams,
} from '@/features/listings/validation/search-listings'

// Search results live on /listings. Old or hand-typed /search links keep
// their query, filters, sort and page.
export default async function SearchRedirect({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const { page, ...state } = parseListingSearchParams(await searchParams)
  redirect(buildSearchHref(state, page))
}
