"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import type { CuratedBrandLogo } from "../data/curated-brands"

export interface BrandCarouselItem {
  slug: string
  name: string
  logo: CuratedBrandLogo | null
  // The /listings URL filtered to this brand.
  href: string
}

interface BrandCarouselProps {
  // The section heading (it also names the row for assistive tech).
  title: string
  description?: string
  brands: BrandCarouselItem[]
}

// Sub-pixel scroll positions (zoom, high-DPI) never quite hit 0 or max.
const EDGE_TOLERANCE = 2

const arrowClass =
  "text-foreground border-border hover:border-foreground focus-visible:ring-ring/50 inline-flex size-10 items-center justify-center rounded-full border bg-background text-lg leading-none outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:opacity-30"

// The homepage's brand logos: a titled section with one horizontally
// scrollable row of links. Touch and trackpad scroll it natively
// (scrollbar hidden); from sm up, ‹ › buttons beside the heading scroll it
// by about a screenful and are hidden when the row fits. Every tile is a link, so Tab walks the brands in order (the
// browser scrolls a focused tile into view). The row is `relative` so
// nothing inside can widen the page.
export function BrandCarousel({ title, description, brands }: BrandCarouselProps) {
  const rowRef = useRef<HTMLUListElement>(null)
  const id = useId()
  const rowId = `${id}-row`
  const headingId = `${id}-heading`
  const [edges, setEdges] = useState({ atStart: true, atEnd: true })

  const update = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    const max = row.scrollWidth - row.clientWidth
    setEdges({ atStart: row.scrollLeft <= EDGE_TOLERANCE, atEnd: row.scrollLeft >= max - EDGE_TOLERANCE })
  }, [])

  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    let frame = 0
    const onChange = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    update()
    row.addEventListener("scroll", onChange, { passive: true })
    const resize = new ResizeObserver(onChange)
    resize.observe(row)
    return () => {
      cancelAnimationFrame(frame)
      row.removeEventListener("scroll", onChange)
      resize.disconnect()
    }
  }, [update])

  function step(direction: -1 | 1) {
    const row = rowRef.current
    if (!row) return
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: reduceMotion ? "auto" : "smooth" })
  }

  const scrollable = !(edges.atStart && edges.atEnd)

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={headingId} className="text-2xl font-bold content:text-3xl">
            {title}
          </h2>
          {description && <p className="text-muted-foreground text-sm content:text-[15px]">{description}</p>}
        </div>
        {scrollable && (
          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={edges.atStart}
              aria-controls={rowId}
              aria-label="Scroll brands left"
              className={arrowClass}
            >
              <span aria-hidden="true">‹</span>
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={edges.atEnd}
              aria-controls={rowId}
              aria-label="Scroll brands right"
              className={arrowClass}
            >
              <span aria-hidden="true">›</span>
            </button>
          </div>
        )}
      </div>
      <ul
        id={rowId}
        ref={rowRef}
        aria-labelledby={headingId}
        className="scrollbar-none relative -mx-4 flex snap-x snap-proximity scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 py-1 sm:-mx-1 sm:scroll-px-1 sm:px-1"
      >
        {brands.map((brand) => (
          <li key={brand.slug} className="shrink-0 snap-start">
            <Link
              href={brand.href}
              className="border-border hover:border-foreground focus-visible:ring-ring/50 flex h-24 w-32 flex-col items-center justify-center gap-2 rounded-2xl border bg-background px-3 outline-none transition-colors focus-visible:ring-3 content:h-28 content:w-40"
            >
              {brand.logo ? (
                <>
                  {/* Decorative: the visible name below labels the link. A
                      small local SVG, so next/image's optimizer adds nothing. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={brand.logo.src}
                    width={brand.logo.width}
                    height={brand.logo.height}
                    alt=""
                    className="h-9 w-full object-contain content:h-10"
                  />
                  <span className="text-sm font-semibold">{brand.name}</span>
                </>
              ) : (
                // No logo file yet: the name as a wordmark, same footprint.
                <span className="text-center text-lg leading-tight font-extrabold tracking-tight uppercase content:text-xl">
                  {brand.name}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
