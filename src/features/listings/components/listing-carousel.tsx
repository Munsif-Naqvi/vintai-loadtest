"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"

interface ListingCarouselProps {
  // Cards shown in the mobile row (the rest are hidden below `sm`).
  total: number
  // Names the row for assistive tech, e.g. "New Arrivals".
  label: string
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

function readPosition(row: HTMLDivElement): CarouselPosition {
  const cards = Array.from(row.children).filter(
    (card): card is HTMLElement => card instanceof HTMLElement && card.offsetParent !== null
  )
  const rowLeft = row.getBoundingClientRect().left
  const lefts = cards.map((card) => card.getBoundingClientRect().left - rowLeft + row.scrollLeft)
  const maxScroll = row.scrollWidth - row.clientWidth
  return {
    index: cards.length === 0 ? 1 : firstVisibleIndex(lefts, cards[0].offsetWidth, row.scrollLeft),
    atStart: row.scrollLeft <= EDGE_TOLERANCE,
    atEnd: row.scrollLeft >= maxScroll - EDGE_TOLERANCE,
  }
}

const arrowClass =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex size-6 items-center justify-center rounded-md text-lg leading-none outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-30"

// The homepage's mobile listing row: scrolls horizontally (scrollbar
// hidden), with ‹ n / total › controls underneath. From `sm` up the row is
// the normal grid and the controls are hidden.
export function ListingCarousel({ total, label, children }: ListingCarouselProps) {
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
        className="scrollbar-none flex snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain pb-1 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:pb-0 lg:grid-cols-4"
      >
        {children}
      </div>

      {total > 1 && (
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
          <p className="text-muted-foreground min-w-8 text-center text-xs tabular-nums" aria-live="polite">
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
