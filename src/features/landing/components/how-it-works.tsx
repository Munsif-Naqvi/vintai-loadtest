const STEPS = [
  {
    number: "01",
    title: "Watch a drop",
    body: "Verified suppliers across the UK and Europe open bales on camera and present items one at a time.",
  },
  {
    number: "02",
    title: "Check the grade",
    body: "VintAI grades each piece as it's presented and shows whether it matches the supplier's declared A or B.",
  },
  {
    number: "03",
    title: "Buy now, ship out",
    body: "Fixed price in GBP. No bidding, no minimums. Track it from Paid through to Completed.",
  },
] as const

// Static marketing copy, signed-out only. "Track it from Paid through to
// Completed" deliberately matches the real order lifecycle
// (Pending -> Paid -> Shipped -> Completed, or Pending -> Payment
// Failed) — there is no Cancelled state, so the copy never implies one.
export function HowItWorks() {
  return (
    // id="how" + scroll-mt-* — the nav's new "How it works" item links
    // to /#how; scroll-mt keeps the section clear of the sticky header
    // (content:h-13 = 52px) when the browser jumps to the anchor.
    <section id="how" className="flex flex-col gap-4 scroll-mt-20">
      <div>
        <h2 className="text-xl font-bold">Three steps, no faff</h2>
        <p className="text-muted-foreground text-sm">
          From a live bale opening to a parcel on your doorstep.
        </p>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-3">
        {STEPS.map((step) => (
          <div key={step.number} className="rounded-xl border border-border bg-card p-5">
            <div className="text-2xl font-extrabold tracking-tight text-brand-amber">
              {step.number}
            </div>
            <p className="mt-2 text-sm font-bold">{step.title}</p>
            <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">{step.body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
