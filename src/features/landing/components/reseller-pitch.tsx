import Link from "next/link"
import { Check } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"

const TICKS = [
  "Graded before you pay, not after it arrives",
  "Fixed GBP pricing, no bidding wars",
  "Verified suppliers only",
] as const

// No cart/queue/bidding language: purchases are fixed-price Buy Now, by
// the bale.
export function ResellerPitch() {
  return (
    <section className="bg-linen overflow-hidden rounded-3xl">
      <div className="grid gap-0 lg:grid-cols-2">
        <div className="relative min-h-[200px] overflow-hidden sm:min-h-[280px] lg:min-h-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/reseller-marketing.webp"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>

        <div className="flex flex-col justify-center gap-4 p-6 sm:p-10 lg:p-14">
          <p className="text-gold-ink font-mono text-xs font-medium tracking-[0.14em]">FOR RESELLERS</p>
          <h2 className="text-3xl leading-tight font-bold sm:text-4xl">Built for people who actually flip.</h2>
          <p className="text-muted-foreground leading-relaxed">
            See every bale before you pay for it. Live grading means no surprises when the parcel
            lands, and you never book a flight to a warehouse again.
          </p>

          <ul className="mt-1 flex flex-col gap-2.5">
            {TICKS.map((tick) => (
              <li key={tick} className="flex items-center gap-2.5 text-sm font-medium sm:text-[15px]">
                <span className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {tick}
              </li>
            ))}
          </ul>

          <Link href="/sign-up" className={buttonVariants({ size: "lg", className: "mt-3 w-full sm:w-fit" })}>
            Create your free account
          </Link>
        </div>
      </div>
    </section>
  )
}
