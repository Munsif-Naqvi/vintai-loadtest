import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"
import { Card } from "@/components/ui/card"

// Only reachable by a Rejected supplier (authorize-route.ts). There's no
// rejection-reason field, so none is shown.
export default async function SupplierRejectedPage() {
  const profile = await getCurrentUserProfile()

  // Defensive guard only; the proxy guarantees a profile.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold content:text-4xl">Application Not Approved</h1>
        <p className="text-muted-foreground text-sm">
          Hello, {profile.display_name ?? "Supplier"}.
        </p>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <p className="text-sm font-semibold">Your supplier application was not approved</p>
        <p className="text-muted-foreground text-sm">
          Supplier functionality (creating listings and going live in a live session)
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
