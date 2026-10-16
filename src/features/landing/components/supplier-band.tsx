import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"

// Shown to signed-out visitors. Links to plain sign-up (there's no role
// pre-selection param).
export function SupplierBand() {
  return (
    <section className="bg-primary text-primary-foreground flex flex-col gap-4 rounded-3xl p-6 sm:flex-row sm:items-center sm:gap-8 sm:px-9 sm:py-7">
      <p className="text-base leading-snug font-semibold sm:flex-1 sm:text-lg">
        Sitting on stock? Get verified, broadcast your own bales, and sell direct in GBP.
      </p>
      <Link href="/sign-up" className={buttonVariants({ variant: "gold", size: "lg", className: "w-full sm:w-auto" })}>
        Apply as a supplier
      </Link>
    </section>
  )
}
