"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/utils/utils"

export interface NavItem {
  href: string
  label: string
}

interface NavLinksProps {
  items: NavItem[]
}

// Active-state matching handles nested routes correctly: /supplier/orders
// is active for /supplier/orders/[orderId], and /supplier/listings is
// active for /supplier/listings/[id]/edit, per this stage's explicit
// requirement. Uses a prefix match, not exact-match, with one deliberate
// exception: a bare "/" item only matches "/" exactly — otherwise every
// other route would also match it as a prefix, which is never the
// intended behavior for a home/root link.
//
// This is presentation only — usePathname() is a purely client-side
// read of the current URL, not an authorization decision of any kind.
// The route itself remains protected by the existing Proxy +
// authorizeRoute(), completely independently of what this component
// highlights. Active state is communicated with BOTH a background
// treatment AND aria-current="page" — never color alone, per this
// stage's accessibility requirement.
function isActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/"
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 5h13M2.5 9h13M2.5 13h13" />
    </svg>
  )
}

// Below the `content` breakpoint (860px — the same one AppShell's header
// already switches on for its own wrap/nowrap behavior), the desktop row
// of links no longer has room and previously just wrapped onto a second
// header row. This is a compact disclosure trigger + dropdown panel
// instead: same destinations, same NavItem[] data, no new nav
// architecture — just a different presentation of the same list below
// the breakpoint. Mirrors UserMenu's own hand-rolled open/outside-click/
// Escape pattern (this codebase's existing convention for a small
// dropdown — no unrelated menu/popover library introduced) rather than
// duplicating that logic into a shared hook, since UserMenu itself is
// out of this refinement's scope.
export function NavLinks({ items }: NavLinksProps) {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!mobileOpen) return

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMobileOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [mobileOpen])

  return (
    <>
      {/* Desktop: unchanged row of links, just now explicitly scoped to
          the `content` breakpoint and up instead of always rendering
          and wrapping below it. */}
      <nav aria-label="Main" className="hidden items-center gap-1 content:flex">
        {items.map((item) => {
          const active = isActive(pathname, item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-foreground"
                  : "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground/85"
              )}
            >
              {item.label}
            </Link>
          )
        })}
      </nav>

      {/* Mobile: a single compact trigger replaces the link row below
          the `content` breakpoint. The panel is absolutely positioned
          (like UserMenu's dropdown) so opening it never pushes page
          content down. */}
      <div ref={containerRef} className="relative content:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((current) => !current)}
          aria-haspopup="true"
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-panel"
          aria-label="Toggle navigation menu"
          className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground flex size-8 items-center justify-center rounded-md outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <MenuIcon />
        </button>

        {mobileOpen && (
          <nav
            id="mobile-nav-panel"
            aria-label="Main"
            className="bg-popover text-popover-foreground absolute top-10 left-0 z-50 flex w-48 flex-col gap-0.5 overflow-hidden rounded-lg border border-border p-1.5 shadow-lg"
          >
            {items.map((item) => {
              const active = isActive(pathname, item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "bg-muted text-foreground"
                      : "text-foreground/80 hover:bg-muted hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
        )}
      </div>
    </>
  )
}
