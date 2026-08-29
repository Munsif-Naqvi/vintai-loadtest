"use client"

import { useEffect, useRef, useState } from "react"

type Phase = "idle" | "scanning" | "done"

const SCAN_DURATION_MS = 3400

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

// Purely presentational marketing animation for the signed-out hero —
// it simulates what VintAI's real live grading looks like, but never
// creates or invokes an actual grading job, session, or listing. The
// "Vintage Denim Jacket" it grades is a fixed demo item, not real
// marketplace data.
//
// State machine: idle -> scanning (tile 35% in view) -> done (3.4s
// later). Runs once per mount and never replays. Respects
// prefers-reduced-motion by starting straight at "done" (lazy initial
// state, not a setState call inside the effect) with no
// observer/timer ever set up.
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
    <div
      ref={tileRef}
      className="ml-auto flex w-full max-w-[300px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl"
    >
      <div
        className="relative aspect-[4/5] overflow-hidden"
        style={{
          background:
            "radial-gradient(120% 90% at 50% 32%, #28563E 0%, #173425 52%, #0B1B12 100%)",
        }}
      >
        <div className="absolute inset-0 flex items-center justify-center p-8">
          <div className="relative flex aspect-[3/4] h-full max-w-full items-center justify-center overflow-hidden rounded-xl bg-white/10 shadow-[0_26px_54px_rgba(0,0,0,0.58)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hero-garment.jpg"
              alt=""
              className="h-full w-full object-cover"
            />
            {pending && <div className="absolute inset-0 bg-black/40" />}
          </div>
        </div>

        <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-1 text-[10.5px] font-extrabold tracking-wide text-white">
          <span className="motion-safe:animate-pulse size-1.5 rounded-full bg-white" />
          LIVE
        </div>
        {/* Simulated figure — never wired to a real viewer count. */}
        <div className="absolute top-3 right-3 rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white/90">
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

        <div className="absolute right-3 bottom-3 left-3 flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg border border-white/20 bg-primary text-[11px] font-extrabold text-white">
            DK
          </div>
          <div className="min-w-0">
            <div className="truncate text-[12px] font-extrabold tracking-wide text-white drop-shadow">
              DENIMKING WHOLESALE
            </div>
            <div className="truncate text-[10px] text-white/80 drop-shadow">
              BALE OPENING — PREMIUM 90S DENIM
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 p-4">
        <div>
          <p className="text-[10px] font-bold tracking-wider text-muted-foreground">
            PRESENTING NOW
          </p>
          <p className="mt-0.5 text-sm font-bold">
            Vintage Denim Jacket <span className="font-medium text-muted-foreground">·</span> Grade A
          </p>
        </div>

        {pending && (
          <div className="rounded-lg border border-border bg-background p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="motion-safe:animate-pulse size-1.5 rounded-full bg-emerald-500" />
              <span className="text-[11px] font-bold tracking-wide text-emerald-600">
                VINTAI GRADING
              </span>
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
            <p className="mt-1 text-[11.5px] text-muted-foreground">
              Analysing fabric, wear and stitching against declared grade…
            </p>
          </div>
        )}

        {done && (
          <div className="flex gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1">
            <div className="flex-1 rounded-lg border border-border bg-background p-2">
              <p className="text-[9px] font-bold tracking-wide text-muted-foreground">
                SUPPLIER DECLARED
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="flex size-6 items-center justify-center rounded-md bg-success-muted text-[13px] font-black text-success">
                  A
                </span>
                <span className="text-xs font-semibold">Grade A</span>
              </div>
            </div>
            <div className="flex-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2">
              <p className="text-[9px] font-bold tracking-wide text-emerald-600">VINTAI VERIFIED</p>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="flex size-6 items-center justify-center rounded-md bg-success-muted text-[13px] font-black text-success">
                  ✓
                </span>
                <span className="text-xs font-semibold text-emerald-600">Match · 94%</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
