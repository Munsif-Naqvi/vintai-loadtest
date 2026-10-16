import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"

interface AwaitingShipmentCardProps {
  count: number
}

// Count of Paid orders; links to the orders list.
export function AwaitingShipmentCard({ count }: AwaitingShipmentCardProps) {
  return (
    <div className="bg-gold-muted flex flex-col justify-between gap-3 rounded-2xl p-5 content:p-6">
      <div>
        <p className="text-gold-ink mb-1.5 text-[13px] font-semibold">Awaiting shipment</p>
        <p className="font-heading text-4xl font-extrabold tracking-tight">
          {count} <span className="text-muted-foreground font-sans text-sm font-semibold">{count === 1 ? "order" : "orders"}</span>
        </p>
      </div>
      <Link href="/supplier/orders" className={buttonVariants({ variant: "ink", className: "w-fit" })}>
        Go to orders
      </Link>
    </div>
  )
}
