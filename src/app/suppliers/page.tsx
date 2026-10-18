import { createClient } from '@/lib/supabase/server'
import type { RawSearchParams } from '@/features/listings/validation/search-listings'
import { parseSupplierDirectoryParams } from '@/features/suppliers/validation/supplier-directory'
import { getSupplierDirectory } from '@/features/suppliers/queries/get-supplier-directory'
import { SupplierDirectory } from '@/features/suppliers/components/supplier-directory'
import { getSupplierListingPreviews } from '@/features/listings/queries/get-supplier-listing-previews'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { getLiveListingIdsForSessions } from '@/features/live-sessions/queries/get-live-listings'
import { getSupplierRatings } from '@/features/reviews/queries/get-reviews'

const STORAGE_BUCKET = 'listing-media'

interface SuppliersPageProps {
  searchParams: Promise<RawSearchParams>
}

// The public supplier directory. State lives in the URL (?q=, ?live=1).
// Suppliers come from public.search_suppliers() (Verified, active
// suppliers; public fields only); live/upcoming status from the public
// live_sessions read and deriveBuyerAvailability(), as on /live.
//
// Each supplier also shows up to 4 of their newest public listings. A
// fixed number of queries whatever the directory size: one batched
// preview read (getSupplierListingPreviews), one cover lookup for every
// previewed listing, and one read of which of them are live now. Previews
// are an extra: if they fail, suppliers are still listed, without them.
// Supplier ratings (beside each name) are one batched read in parallel
// with the previews; a supplier without reviews shows none.
export default async function SuppliersPage({ searchParams }: SuppliersPageProps) {
  const state = parseSupplierDirectoryParams(await searchParams)
  const supabase = await createClient()
  const view = await getSupplierDirectory(supabase, state)

  const entries = view.kind === 'ok' ? view.entries : []
  const supplierIds = entries.map((entry) => entry.supplier.id)
  const [previews, ratingBySupplierId] = await Promise.all([
    getSupplierListingPreviews(supabase, supplierIds),
    getSupplierRatings(supabase, supplierIds),
  ])
  const previewsBySupplierId = previews.ok ? previews.bySupplierId : new Map()
  const previewIds = [...previewsBySupplierId.values()].flat().map((listing) => listing.id)
  const liveSessions = entries.flatMap((entry) => (entry.live ? [entry.live] : []))

  const [covers, liveListingIds] = await Promise.all([
    getListingCoversByIds(supabase, previewIds),
    getLiveListingIdsForSessions(supabase, liveSessions),
  ])
  const coverUrlByListingId = new Map(
    covers.map((cover) => [
      cover.listing_id,
      supabase.storage.from(STORAGE_BUCKET).getPublicUrl(cover.storage_path).data.publicUrl,
    ])
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Suppliers</h1>
        <p className="text-muted-foreground text-sm">Find a supplier, see who&apos;s live, and browse their stock.</p>
      </div>
      <SupplierDirectory
        state={state}
        view={view}
        previewsBySupplierId={previewsBySupplierId}
        coverUrlByListingId={coverUrlByListingId}
        liveListingIds={liveListingIds}
        ratingBySupplierId={ratingBySupplierId}
      />
    </div>
  )
}
