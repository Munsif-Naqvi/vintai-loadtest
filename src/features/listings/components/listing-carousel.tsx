"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "@/utils/utils"

interface ListingCarouselProps {
  // Cards shown in the mobile row (the rest are hidden below `sm`).
  total: number
  // Names the row for assistive tech, e.g. "New Arrivals".
  label: string
  // Grid columns from `lg` up (3 for a six-card rail: two even rows).
  desktopColumns?: 3 | 4
  // Extra classes for the row (merged, so they can override the grid
  // columns, e.g. "sm:grid-cols-4" for a 4-card preview).
  rowClassName?: string
  children: ReactNode
}

interface CarouselPosition {
  // 1-based index of the first visible card.
  index: number
  atStart: boolean
  atEnd: boolean
}

// A card counts as visible once more than half of it is in view.
export function firstVisibleIndex(cardLefts: number[], cardWidth: number, scrollLeft: number): number {
  const found = cardLefts.findIndex((left) => left + cardWidth / 2 > scrollLeft)
  return (found === -1 ? cardLefts.length - 1 : found) + 1
}

// Sub-pixel scroll positions (zoom, high-DPI) never quite hit 0 or max.
const EDGE_TOLERANCE = 2

// Position from measured card offsets (relative to the row's scroll
// origin). Scrolled to the end, the last card is fully shown but never the
// first visible one, so the end reads "total / total". A row that doesn't
// scroll at all stays at 1.
export function carouselPosition(
  cardLefts: number[],
  cardWidth: number,
  scrollLeft: number,
  maxScroll: number
): CarouselPosition {
  const atEnd = scrollLeft >= maxScroll - EDGE_TOLERANCE
  const scrolledToEnd = atEnd && maxScroll > EDGE_TOLERANCE
  return {
    index:
      cardLefts.length === 0
        ? 1
        : scrolledToEnd
          ? cardLefts.length
          : firstVisibleIndex(cardLefts, cardWidth, scrollLeft),
    atStart: scrollLeft <= EDGE_TOLERANCE,
    atEnd,
  }
}

function readPosition(row: HTMLDivElement): CarouselPosition {
  const cards = Array.from(row.children).filter(
    (card): card is HTMLElement => card instanceof HTMLElement && card.offsetParent !== null
  )
  const rowLeft = row.getBoundingClientRect().left
  const lefts = cards.map((card) => card.getBoundingClientRect().left - rowLeft + row.scrollLeft)
  return carouselPosition(lefts, cards[0]?.offsetWidth ?? 0, row.scrollLeft, row.scrollWidth - row.clientWidth)
}

const arrowClass =
  "text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring inline-flex size-11 items-center justify-center rounded-full text-xl leading-none outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-30"

// The homepage's mobile listing row: scrolls horizontally (scrollbar
// hidden), with ‹ n / total › controls underneath. The row is `relative`
// so absolutely positioned bits inside cards (e.g. sr-only text) are
// clipped by it instead of widening the page. From `sm` up the row is
// the normal grid and the controls are hidden.
export function ListingCarousel({ total, label, desktopColumns = 4, rowClassName, children }: ListingCarouselProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  // Server render / before measuring: the row starts at its first card.
  const [position, setPosition] = useState<CarouselPosition>({ index: 1, atStart: true, atEnd: total <= 1 })

  const update = useCallback(() => {
    if (rowRef.current) setPosition(readPosition(rowRef.current))
  }, [])

  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    update()
    row.addEventListener("scroll", onScroll, { passive: true })
    const resize = new ResizeObserver(onScroll)
    resize.observe(row)
    return () => {
      cancelAnimationFrame(frame)
      row.removeEventListener("scroll", onScroll)
      resize.disconnect()
    }
  }, [update])

  // Moves by about one card (its width plus the gap).
  function step(direction: -1 | 1) {
    const row = rowRef.current
    const card = row?.firstElementChild as HTMLElement | null
    if (!row || !card) return
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    row.scrollBy({ left: direction * (card.offsetWidth + gap), behavior: reduceMotion ? "auto" : "smooth" })
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={rowRef}
        role="region"
        aria-label={label}
        className={cn(
          "scrollbar-none relative flex snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain pb-1 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:pb-0",
          desktopColumns === 4 && "lg:grid-cols-4",
          rowClassName
        )}
      >
        {children}
      </div>

      {/* Hidden once measured when every card already fits (e.g. two
          cards): there is nothing to scroll to. */}
      {total > 1 && !(position.atStart && position.atEnd) && (
        <div className="flex items-center justify-center gap-0.5 sm:hidden">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={position.atStart}
            aria-label={`Previous ${label} listing`}
            className={arrowClass}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <p className="text-muted-foreground min-w-10 text-center font-mono text-xs tabular-nums" aria-live="polite">
            <span className="sr-only">Showing listing </span>
            {position.index}
            <span aria-hidden="true"> / </span>
            <span className="sr-only"> of </span>
            {total}
          </p>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={position.atEnd}
            aria-label={`Next ${label} listing`}
            className={arrowClass}
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>
      )}
    </div>
  )
}
