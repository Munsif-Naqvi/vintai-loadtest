import Link from "next/link"
import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"

// Authentication and authorization for this route are already enforced
// by the Proxy + authorizeRoute() before this page ever renders — only
// a Supplier whose supplier_verification_status is exactly 'Pending'
// can reach /supplier/pending (see authorize-route.ts: a Verified
// supplier is routed to /supplier, a Rejected one to
// /supplier/rejected, before this page ever renders). This page does
// not re-check verification status itself, and does not introduce any
// new restriction — everything a Pending supplier can or cannot do is
// already decided by the existing authorization rules; this page only
// explains that state.
//
// Rendered inside AppShell (via app/supplier/layout.tsx), which already
// provides the page's outer <main> and nav — this page returns a plain
// container, not a second <main> or another min-h-screen layout.
export default async function SupplierPendingPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only: the Proxy guarantees an authorized, Pending supplier
  // profile reaches this point, so this is not a second authorization
  // policy — just a guard against rendering with no data if that
  // invariant is ever violated.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold">Application Under Review</h1>
        <p className="text-muted-foreground text-sm">
          Welcome, {profile.display_name ?? "Supplier"}.
        </p>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <p className="text-sm font-semibold">Your supplier application is under review</p>
        <p className="text-muted-foreground text-sm">
          VintAI is reviewing your supplier account. Supplier functionality — creating
          listings and going live in a live session — is not available until your
          application is approved.
        </p>
        <p className="text-muted-foreground text-sm">
          Once VintAI approves your application, supplier functionality will become
          available automatically.
        </p>
        <p className="text-muted-foreground text-sm">
          In the meantime, you are welcome to browse the marketplace. If you have
          questions about your application, please contact support.
        </p>
        <Link
          href="/listings"
          className={buttonVariants({ variant: "secondary", size: "sm", className: "w-fit" })}
        >
          Browse the marketplace
        </Link>
      </Card>
    </div>
  )
}
