import Link from "next/link"
import { Check } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"

const TICKS = [
  "Graded before you pay, not after it arrives",
  "Fixed GBP pricing, no bidding wars",
  "Verified suppliers only",
] as const

// Static marketing copy, signed-out only. No cart/queue/reservation/
// bidding language anywhere here, matching the domain's fixed-price
// Buy Now model.
export function ResellerPitch() {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="grid gap-0 lg:grid-cols-2">
        <div className="relative min-h-[220px] overflow-hidden bg-muted lg:min-h-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/reseller-marketing.webp"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>

        <div className="flex flex-col justify-center gap-3 p-6 sm:p-10">
          <p className="text-[11px] font-bold tracking-wide text-muted-foreground">
            FOR RESELLERS
          </p>
          <h2 className="text-2xl leading-tight font-extrabold tracking-tight sm:text-3xl">
            Built for people who actually flip.
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Per-piece buying means no dead stock. Live grading means no surprises when the parcel
            lands. And you never book a flight to a warehouse again.
          </p>

          <ul className="mt-2 flex flex-col gap-2">
            {TICKS.map((tick) => (
              <li key={tick} className="flex items-center gap-2 text-sm font-medium">
                <span className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-success-muted text-success">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {tick}
              </li>
            ))}
          </ul>

          <Link href="/sign-up" className={buttonVariants({ className: "mt-4 w-fit" })}>
            Create your free account
          </Link>
        </div>
      </div>
    </section>
  )
}
