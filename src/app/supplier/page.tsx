import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { LogoutButton } from '@/features/auth/components/logout-button'
import { createClient } from '@/lib/supabase/server'
import { getCurrentMonthRange } from '@/features/orders/month-range'
import { getSupplierMonthlyGmv } from '@/features/orders/queries/get-supplier-monthly-gmv'
import { formatPrice } from '@/lib/currency'

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page ever renders. This page
// does not re-check role or verification status — it only reads the
// profile the Proxy already confirmed access for.
export default async function SupplierPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only: the Proxy guarantees an authorized Supplier profile
  // reaches this point, so this isn't a second authorization policy —
  // just a guard against rendering with no data if that invariant is
  // ever violated.
  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }

  // GMV is fetched only when the supplier is Verified — an unverified
  // supplier's dashboard renders exactly as it did before this
  // milestone, with no GMV section at all. This is enforced here, not
  // just visually: the RPC call itself simply isn't made for an
  // unverified supplier, so there's no fetched value to accidentally
  // leak even if the surrounding JSX were ever restructured.
  const monthRange = getCurrentMonthRange()
  const gmv =
    profile.supplier_verification_status === 'Verified'
      ? await getSupplierMonthlyGmv(await createClient(), monthRange)
      : null

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Supplier</h1>
        <p className="text-sm text-muted-foreground">
          Role: {profile.role}
        </p>
        <p className="text-sm text-muted-foreground">
          Verification status: {profile.supplier_verification_status}
        </p>
      </div>

      {gmv !== null && (
        <div className="flex flex-col gap-1 rounded-md border border-input p-4">
          <h2 className="text-sm font-medium text-muted-foreground">{monthRange.label} GMV</h2>
          <p className="text-2xl font-semibold">{formatPrice(gmv)}</p>
        </div>
      )}

      <LogoutButton />
    </main>
  )
}