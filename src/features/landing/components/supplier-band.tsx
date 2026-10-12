import Link from "next/link"

// Shown to everyone. Links to plain sign-up (there's no role
// pre-selection param).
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
