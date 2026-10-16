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
// Height: from lg it fills the screen below the 64px header. Below lg it
// is only as tall as its content, so listings start right after it on a
// phone instead of a full screen further down.
export function HeroSection({ liveSessionCount }: HeroSectionProps) {
  return (
    <section className="bg-sidebar relative w-full overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hero-vintai.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-[50%_30%] lg:object-[50%_38%]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/85 to-black/95 lg:bg-gradient-to-r lg:from-black/90 lg:via-black/75 lg:to-black/55" />

      <div className="relative mx-auto flex w-full max-w-6xl items-center px-4 py-8 content:px-6 sm:py-12 lg:min-h-[calc(100svh-64px)] lg:py-16">
        <div className="grid w-full gap-7 lg:grid-cols-[1fr_320px] lg:items-center lg:gap-14">
          <div className="flex flex-col gap-4 lg:gap-5">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white/90">
              <span className="motion-safe:animate-pulse bg-live size-1.5 rounded-full" />
              {liveSessionCount > 0
                ? `${liveSessionCount} ${liveSessionCount === 1 ? "session" : "sessions"} live now`
                : "No sessions live right now"}
            </div>

            <h1 className="text-[2.75rem] leading-[1] font-extrabold text-white sm:text-6xl lg:text-7xl">
              Source better vintage, <span className="text-gold">LIVE.</span>
            </h1>

            <p className="max-w-md text-[15px] leading-relaxed text-white/80 sm:text-lg">
              Watch suppliers present listings, AI grade, and open bales live. Discover vintage
              wholesale across the UK and Europe.
            </p>

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:gap-3">
              <Link href="/sign-up" className={buttonVariants({ variant: "gold", size: "lg" })}>
                Sign up free
              </Link>
              <Link
                href="/live"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className: "border-white/30 bg-white/10 text-white hover:bg-white/15 hover:text-white",
                })}
              >
                Watch a live drop
              </Link>
            </div>

            <p className="text-center text-xs text-white/70 sm:text-left sm:text-[13px]">
              Free to watch and browse. An account is only needed to buy.
            </p>
          </div>

          <HeroGradingTile />
        </div>
      </div>
    </section>
  )
}
