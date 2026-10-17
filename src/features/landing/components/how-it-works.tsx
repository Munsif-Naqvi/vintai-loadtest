import { ScrollToSectionOnArrival } from "@/components/layout/hash-link"

const STEPS = [
  {
    number: "01",
    title: "Watch a drop",
    body: "Verified suppliers open bales on camera and present items one at a time.",
  },
  {
    number: "02",
    title: "Check the grade",
    body: "VintAI grades each piece as it's presented and shows whether it matches the supplier's declared grade.",
  },
  {
    number: "03",
    title: "Buy now, ship out",
    body: "Fixed price in GBP. No bidding, no minimums. Track it from Paid through to Completed.",
  },
] as const

// Copy matches the real order lifecycle (there's no Cancelled state).
export function HowItWorks() {
  return (
    // Target of the nav's /#how link; scroll-mt clears the sticky header.
    // tabIndex -1: HashLink moves focus here, so keyboard users continue
    // from the section, as with a native anchor jump.
    <section
      id="how"
      tabIndex={-1}
      aria-labelledby="how-heading"
      className="flex scroll-mt-24 flex-col gap-6 outline-none content:gap-8"
    >
      <ScrollToSectionOnArrival id="how" />
      <div className="flex flex-col gap-1.5">
        <p className="text-gold-ink font-mono text-xs font-medium tracking-[0.14em]">HOW IT WORKS</p>
        <h2 id="how-heading" className="text-3xl font-bold content:text-4xl">
          Three steps, no faff
        </h2>
        <p className="text-muted-foreground">From a live bale opening to a parcel on your doorstep.</p>
      </div>

      <ol className="grid gap-6 sm:grid-cols-3 content:gap-10">
        {STEPS.map((step) => (
          <li key={step.number} className="border-foreground flex gap-4 border-t-2 pt-4 sm:flex-col sm:gap-2.5 sm:pt-5">
            <span className="font-heading text-gold text-3xl leading-none font-extrabold sm:text-5xl" aria-hidden="true">
              {step.number}
            </span>
            <div className="flex flex-col gap-1.5">
              <p className="text-lg font-semibold">{step.title}</p>
              <p className="text-muted-foreground text-sm leading-relaxed sm:text-[15px]">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
