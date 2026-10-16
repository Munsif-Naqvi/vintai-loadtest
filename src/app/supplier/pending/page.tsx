import Link from "next/link"
import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"

// Only reachable by a Pending supplier (authorize-route.ts); this page
// just explains that state.
export default async function SupplierPendingPage() {
  const profile = await getCurrentUserProfile()

  // Defensive guard only; the proxy guarantees a profile.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold content:text-4xl">Application Under Review</h1>
        <p className="text-muted-foreground text-sm">
          Welcome, {profile.display_name ?? "Supplier"}.
        </p>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <p className="text-sm font-semibold">Your supplier application is under review</p>
        <p className="text-muted-foreground text-sm">
          VintAI is reviewing your supplier account. Supplier functionality (creating
          listings and going live in a live session) is not available until your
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
          href="/live"
          className={buttonVariants({ variant: "secondary", size: "sm", className: "w-fit" })}
        >
          Browse the marketplace
        </Link>
      </Card>
    </div>
  )
}
