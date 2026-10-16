"use client"

import { useEffect, useRef, useState } from "react"

type Phase = "idle" | "scanning" | "done"

const SCAN_DURATION_MS = 3400

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

// Marketing animation only: simulates live grading on a fixed demo item
// and never touches real data. idle -> scanning (35% in view) -> done
// (3.4s later), once per mount. With reduced motion it starts at "done"
// and sets up no observer or timer.
export function HeroGradingTile() {
  const [reducedMotion] = useState(prefersReducedMotion)
  const [phase, setPhase] = useState<Phase>(() => (prefersReducedMotion() ? "done" : "idle"))
  const tileRef = useRef<HTMLDivElement>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (reducedMotion) {
      return
    }

    const el = tileRef.current
    if (!el) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          setPhase("scanning")
          timeoutRef.current = setTimeout(() => setPhase("done"), SCAN_DURATION_MS)
        }
      },
      { threshold: 0.35 }
    )
    observer.observe(el)

    return () => {
      observer.disconnect()
      clearTimeout(timeoutRef.current)
    }
  }, [reducedMotion])

  const scanning = phase === "scanning"
  const pending = phase !== "done"
  const done = phase === "done"

  return (
    // Phones: a compact sideways card (photo left, result right) so the
    // hero stays short. From lg: the tall tile beside the headline.
    <div
      ref={tileRef}
      className="bg-card text-card-foreground flex w-full overflow-hidden rounded-2xl shadow-2xl lg:ml-auto lg:max-w-[320px] lg:flex-col"
    >
      <div
        className="relative w-28 shrink-0 overflow-hidden sm:w-36 lg:aspect-[4/5] lg:w-auto"
        style={{
          background:
            "radial-gradient(120% 90% at 50% 32%, #28563E 0%, #173425 52%, #0B1B12 100%)",
        }}
      >
        <div className="absolute inset-0 flex items-center justify-center p-3 lg:px-8 lg:pt-10 lg:pb-14">
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-lg bg-white/10 shadow-[0_26px_54px_rgba(0,0,0,0.58)] lg:aspect-[3/4] lg:w-auto lg:max-w-full lg:rounded-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hero-garment.webp"
              alt=""
              className="h-full w-full object-cover"
            />
            {pending && <div className="absolute inset-0 bg-black/40" />}
          </div>
        </div>

        <div className="bg-live absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-extrabold tracking-wide text-white lg:top-3 lg:left-3 lg:gap-1.5 lg:px-2.5 lg:py-1 lg:text-[10.5px]">
          <span className="motion-safe:animate-pulse size-1.5 rounded-full bg-white" />
          LIVE
        </div>
        {/* Simulated figure, not a real viewer count. */}
        <div className="absolute top-3 right-3 hidden rounded-md bg-black/55 px-2.5 py-1 font-mono text-[11px] font-semibold text-white/90 lg:block">
          128 watching
        </div>

        {scanning && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-full animate-[scan-sweep_1.6s_cubic-bezier(0.4,0,0.6,1)_infinite]">
              <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_14px_3px_rgba(52,211,153,0.55)]" />
              <div className="absolute inset-x-0 -top-[58px] h-[58px] bg-gradient-to-b from-emerald-400/0 to-emerald-400/15" />
            </div>
          </div>
        )}

        <div className="absolute right-3 bottom-3 left-3 hidden items-center gap-2 lg:flex">
          <div className="bg-primary flex size-7 items-center justify-center rounded-lg border border-white/20 text-[11px] font-extrabold text-white">
            DK
          </div>
          <div className="min-w-0">
            <div className="truncate text-[12px] font-extrabold tracking-wide text-white drop-shadow">
              DENIMKING WHOLESALE
            </div>
            <div className="truncate text-[10px] text-white/80 drop-shadow">
              Bale opening, premium 90s denim
            </div>
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-center gap-2.5 p-3 sm:p-4">
        <div>
          <p className="text-muted-foreground font-mono text-[9.5px] font-medium tracking-[0.12em]">
            PRESENTING NOW
          </p>
          <p className="mt-0.5 text-sm font-bold">
            Vintage denim jacket <span className="text-muted-foreground font-medium">· Grade A</span>
          </p>
        </div>

        {pending && (
          <div className="border-border bg-linen rounded-xl border p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="motion-safe:animate-pulse size-1.5 rounded-full bg-emerald-500" />
              <span className="text-primary text-[11px] font-bold tracking-wide">VINTAI GRADING</span>
              <span className="ml-auto flex gap-0.5">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="motion-safe:animate-bounce size-1 rounded-full bg-emerald-500"
                    style={{ animationDelay: `${i * 150}ms` }}
                  />
                ))}
              </span>
            </div>
            <p className="text-muted-foreground mt-1 hidden text-[11.5px] sm:block">
              Analysing fabric, wear and stitching against declared grade…
            </p>
          </div>
        )}

        {done && (
          <div className="flex flex-col gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 sm:flex-row">
            <div className="border-border flex-1 rounded-xl border p-2">
              <p className="text-muted-foreground font-mono text-[9px] font-medium tracking-wide">SUPPLIER DECLARED</p>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="bg-gold-muted text-gold-ink border-gold/50 flex size-6 items-center justify-center rounded-md border text-[13px] font-black">
                  A
                </span>
                <span className="text-xs font-semibold">Grade A</span>
              </div>
            </div>
            <div className="border-success/30 bg-primary-muted flex-1 rounded-xl border p-2">
              <p className="text-primary font-mono text-[9px] font-medium tracking-wide">VINTAI CHECK</p>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-md text-[13px] font-black">
                  ✓
                </span>
                <span className="text-primary text-xs font-semibold">Match · 94%</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
