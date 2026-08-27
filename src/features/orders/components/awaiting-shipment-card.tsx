import Link from "next/link"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"

interface AwaitingShipmentCardProps {
  count: number
}

// Maps the wireframe's .dash-side-card onto the existing
// getOrdersAwaitingShipment() derivation (orders with status = 'Paid',
// see docs/orders.md) — no new query. Links to the existing, unmigrated
// /supplier/orders list (out of scope for this stage — see Scope
// discipline) rather than a filtered view that doesn't exist yet.
export function AwaitingShipmentCard({ count }: AwaitingShipmentCardProps) {
  return (
    <Card className="flex flex-col justify-between gap-3 p-5">
      <div>
        <p className="text-muted-foreground mb-2 text-xs font-bold tracking-wide uppercase">
          Awaiting shipment
        </p>
        <p className="text-2xl font-extrabold">
          {count} <span className="text-muted-foreground text-sm font-semibold">orders</span>
        </p>
      </div>
      <Link href="/supplier/orders" className={buttonVariants({ variant: "secondary", size: "sm", className: "w-fit" })}>
        Go to orders
      </Link>
    </Card>
  )
}
