import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { HeroGradingTile } from "./hero-grading-tile"

interface HeroSectionProps {
  liveSessionCount: number
}

// Signed-out marketing hero. The background photo is a placeholder
// until a licensed image replaces it. The pill shows the real live count.
//
// Full-bleed by layout, not CSS tricks: (marketplace)/layout.tsx passes
// fullBleedMain={!profile}, so <main> has no max-width here and this can
// be plain w-full. (100vw/negative-margin and JS measurement approaches
// all failed on real devices.)
//
// min-height subtracts AppShell's fixed header height (48px / 52px).
export function HeroSection({ liveSessionCount }: HeroSectionProps) {
  return (
    <section className="relative w-full overflow-hidden bg-sidebar">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hero-vintai.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-[50%_38%]"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/75 to-black/55" />

      <div className="relative mx-auto flex min-h-[calc(100svh-48px)] w-full max-w-6xl items-center px-4 py-12 content:min-h-[calc(100svh-52px)] content:px-6 sm:py-16">
        <div className="grid w-full gap-8 lg:grid-cols-2 lg:items-center lg:gap-12">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white/85">
              <span className="motion-safe:animate-pulse size-1.5 rounded-full bg-destructive" />
              {liveSessionCount > 0
                ? `${liveSessionCount} ${liveSessionCount === 1 ? "session" : "sessions"} live now`
                : "No sessions live right now"}
            </div>

            <h1 className="mt-4 text-4xl leading-[1.05] font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Source better vintage, <span className="text-brand-amber">LIVE.</span>
            </h1>

            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/75 sm:text-base">
              Watch suppliers present listings, AI grade, and open bales live. Discover vintage
              wholesale across the UK and Europe.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/sign-up" className={buttonVariants({ variant: "amber", size: "lg" })}>
                Sign up free
              </Link>
              <Link
                href="/live"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className: "border-white/25 bg-white/10 text-white hover:bg-white/15 hover:text-white",
                })}
              >
                Watch a live drop
              </Link>
            </div>

            <p className="mt-4 text-xs text-white/70">
              Free to watch and browse. An account is only needed to buy.
            </p>
          </div>

          <HeroGradingTile />
        </div>
      </div>
    </section>
  )
}
