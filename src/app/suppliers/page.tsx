import { createClient } from '@/lib/supabase/server'
import type { RawSearchParams } from '@/features/listings/validation/search-listings'
import { parseSupplierDirectoryParams } from '@/features/suppliers/validation/supplier-directory'
import { getSupplierDirectory } from '@/features/suppliers/queries/get-supplier-directory'
import { SupplierDirectory } from '@/features/suppliers/components/supplier-directory'

interface SuppliersPageProps {
  searchParams: Promise<RawSearchParams>
}

// The public supplier directory. State lives in the URL (?q=, ?live=1).
// Suppliers come from public.search_suppliers() (Verified, active
// suppliers; public fields only); live/upcoming status from the public
// live_sessions read and deriveBuyerAvailability(), as on /live.
export default async function SuppliersPage({ searchParams }: SuppliersPageProps) {
  const state = parseSupplierDirectoryParams(await searchParams)
  const supabase = await createClient()
  const view = await getSupplierDirectory(supabase, state)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Suppliers</h1>
        <p className="text-muted-foreground text-sm">Find a supplier, see who&apos;s live, and browse their stock.</p>
      </div>
      <SupplierDirectory state={state} view={view} />
    </div>
  )
}
