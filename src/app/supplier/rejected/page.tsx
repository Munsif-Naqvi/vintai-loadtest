import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"
import { Card } from "@/components/ui/card"

// Authentication and authorization for this route are already enforced
// by the Proxy + authorizeRoute() before this page ever renders — only
// a Supplier whose supplier_verification_status is exactly 'Rejected'
// can reach /supplier/rejected (see authorize-route.ts). This page does
// not re-check verification status itself, and introduces no new
// restriction, workflow, or status — everything is already decided by
// the existing authorization rules and the existing
// SupplierVerificationStatus enum ('NotApplied' | 'Pending' | 'Verified'
// | 'Rejected', see features/auth/types.ts). The current data model has
// no rejection-reason field anywhere, so none is shown here — inventing
// one would misrepresent data that does not exist.
//
// Rendered inside AppShell (via app/supplier/layout.tsx), which already
// provides the page's outer <main> and nav — this page returns a plain
// container, not a second <main> or another min-h-screen layout.
export default async function SupplierRejectedPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only: the Proxy guarantees an authorized, Rejected
  // supplier profile reaches this point, so this is not a second
  // authorization policy — just a guard against rendering with no data
  // if that invariant is ever violated.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold">Application Not Approved</h1>
        <p className="text-muted-foreground text-sm">
          Hello, {profile.display_name ?? "Supplier"}.
        </p>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <p className="text-sm font-semibold">Your supplier application was not approved</p>
        <p className="text-muted-foreground text-sm">
          Supplier functionality — creating listings and going live in a live session —
          is not available while your account is in this status.
        </p>
        <p className="text-muted-foreground text-sm">
          If you have questions about your application or its status, please contact
          support.
        </p>
      </Card>
    </div>
  )
}
