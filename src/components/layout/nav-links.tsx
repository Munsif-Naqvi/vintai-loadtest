"use client"

import { useEffect, useRef, useState } from "react"
import { HashLink } from "./hash-link"
import { usePathname } from "next/navigation"

import { cn } from "@/utils/utils"

export interface NavItem {
  href: string
  label: string
  // Static red dot marking the Live link. Decoration only: the shell knows
  // nothing about whether anyone is actually live.
  liveDot?: boolean
}

interface NavLinksProps {
  items: NavItem[]
}

// Prefix match so nested routes stay active; "/" matches only exactly.
// Presentation only, not authorization. Active state uses both styling
// and aria-current="page".
function isActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/"
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

function LiveDot() {
  return <span aria-hidden="true" className="bg-live size-1.5 shrink-0 rounded-full" />
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
    </svg>
  )
}

// The desktop link row, from `lg` up. Below that, MobileNavMenu takes over.
export function NavLinks({ items }: NavLinksProps) {
  const pathname = usePathname()

  return (
    <nav aria-label="Main" className="hidden items-center gap-6 lg:flex">
      {items.map((item) => {
        const active = isActive(pathname, item.href)
        return (
          <HashLink
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 border-b-2 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
              active
                ? "border-gold text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent"
            )}
          >
            {item.liveDot && <LiveDot />}
            {item.label}
          </HashLink>
        )
      })}
    </nav>
  )
}

// Below `lg`: one menu button at the right end of the header; the panel
// drops down full-width under it (outside click and Escape close it).
export function MobileNavMenu({ items }: NavLinksProps) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="mobile-nav-panel"
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        className="text-foreground hover:bg-muted focus-visible:ring-ring/50 flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-3"
      >
        <MenuIcon open={open} />
      </button>

      {open && (
        <nav
          id="mobile-nav-panel"
          aria-label="Main"
          className="bg-background absolute inset-x-0 top-full z-50 flex flex-col border-b border-border px-2 py-2 shadow-lg"
        >
          {items.map((item) => {
            const active = isActive(pathname, item.href)
            return (
              <HashLink
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  "focus-visible:ring-ring/50 flex h-12 items-center gap-2 rounded-xl px-4 text-base font-medium outline-none focus-visible:ring-3",
                  active ? "bg-muted text-foreground" : "text-foreground/85 hover:bg-muted"
                )}
              >
                {item.liveDot && <LiveDot />}
                {item.label}
              </HashLink>
            )
          })}
        </nav>
      )}
    </div>
  )
}
