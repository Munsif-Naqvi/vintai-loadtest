import { getCurrentUserProfile } from '@/features/auth/queries/get-current-user-profile'
import { LogoutButton } from '@/features/auth/components/logout-button'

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

      <LogoutButton />
    </main>
  )
}