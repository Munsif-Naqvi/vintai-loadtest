import Link from "next/link"

// Thin CTA band, not a full marketing section — shown to both
// signed-out and signed-in visitors (a reseller browsing is still a
// plausible supplier lead). Links straight to sign-up; there is no
// role-selection query param in SignUpForm to pre-target, so this
// intentionally doesn't invent one.
export function SupplierBand() {
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-xl border border-success/25 bg-success-muted px-5 py-4">
      <p className="text-sm font-semibold text-primary">
        Sitting on stock? Get verified, broadcast your own bales, and sell direct in GBP.
      </p>
      <Link href="/sign-up" className="ml-auto text-sm font-bold whitespace-nowrap text-primary hover:underline">
        Apply as a supplier →
      </Link>
    </section>
  )
}
