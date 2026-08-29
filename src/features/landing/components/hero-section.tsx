import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { HeroGradingTile } from "./hero-grading-tile"

interface HeroSectionProps {
  liveSessionCount: number
}

// Signed-out-only marketing hero. Background photo is a placeholder
// (public/hero-vintai.jpg) until a licensed, full-bleed source replaces
// it — see the wireframe README's own note on this. The live-count pill
// reflects the real count of currently live sessions the page already
// fetched (getPublicLiveSessions), unlike the wireframe's static "2
// sessions live now" mock copy.
//
// Full-bleed, full-viewport layout — architecture, not a CSS trick:
// AppShell's <main> normally applies `mx-auto max-w-6xl px-4 py-6
// content:px-6 content:py-7` to every page. Three different ways of
// fighting that constraint FROM the hero itself were tried and each
// failed on real hardware for a different reason: `position:relative;
// left:50%; margin-left:-50vw; width:100vw` assumes `vw` agrees with
// the page's real usable width, which it didn't on a real report;
// `mx-[calc(50%-50vw)]` needs a whitespace-escaped calc() a Tailwind
// arbitrary value can't express without `_`; and even a `getBoundingClientRect`
// + `ResizeObserver` JS measurement — which should have been immune to
// both issues — still didn't resolve it. All three were trying to make
// the hero wider than a FIXED-width ancestor by fighting it from
// inside, which is inherently fragile. The actual fix is architectural:
// (marketplace)/layout.tsx passes `fullBleedMain={!profile}` to
// AppShell, which then renders <main> with NO max-width/padding at all
// on this page when signed out — the same shape as the original
// approved wireframe, where the hero is a plain top-level <section>
// and every OTHER section applies its own `max-width`/`margin: 0 auto`
// individually (see (marketplace)/page.tsx, which re-applies that
// exact constraint around the non-hero sections). With no fixed-width
// ancestor above it, this section just needs to be `w-full` — no
// vw, no calc(), no measurement, nothing that can disagree with the
// real layout.
//
// Height: `min-h-[calc(100svh-48px)] content:min-h-[calc(100svh-52px)]`
// matches AppShell's header, which is a genuinely fixed `h-12`/`content:h-13`
// (48px/52px) — not padding-derived — specifically so this number can
// be hardcoded here without drifting out of sync with the header's own
// real rendered height.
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
